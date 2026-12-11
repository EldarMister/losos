import "reflect-metadata";
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { ConfigService } from "@nestjs/config";
import { NikitaOtpService } from "../src/auth/nikita-otp.service";
import { NikitaSmsError, sendNikitaSmsCode, verifyNikitaSmsCode } from "../src/auth/nikita-sms";

const secret = "private-test-secret-with-more-than-32-characters";
const options = {
  login: "shared-account",
  password: "test&password<>\"'",
  secret,
  sender: "NktaSushiKG" as const,
  brand: "NAKTA SUSHI" as const,
  phone: "+996 555 123 456",
  transactionId: "0123456789abcdef0123456789abcdef",
};

function captureSms(context: TestContext) {
  const requests: Array<{ url: string; init: RequestInit; body: string; id: string; code: string }> = [];
  context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = String(init.body);
    const id = /<id>([^<]+)<\/id>/.exec(body)?.[1] || "";
    const code = /код (\d{6})/.exec(body)?.[1] || "";
    requests.push({ url, init, body, id, code });
    return new Response(`<response><id>${id}</id><status>0</status><phones>1</phones><smscnt>1</smscnt></response>`);
  });
  return requests;
}

test("Nikita SMS binds sender, brand, phone and a six-digit code in an escaped XML request", async (context) => {
  const requests = captureSms(context);
  const token = await sendNikitaSmsCode(options);
  assert.equal(requests.length, 1);
  const request = requests[0];
  assert.equal(request.url, "https://smspro.nikita.kg/api/message");
  assert.equal(request.init.method, "POST");
  assert.equal(request.init.redirect, "error");
  assert.match(request.body, /<pwd>test&amp;password&lt;&gt;&quot;&apos;<\/pwd>/);
  assert.match(request.body, /<sender>NktaSushiKG<\/sender>/);
  assert.match(request.body, /<phones><phone>996555123456<\/phone><\/phones>/);
  assert.match(request.body, /<text>NAKTA SUSHI: код \d{6}\. Действует 5 мин\.<\/text>/);
  assert.match(request.id, /^[a-z0-9]{12}$/);
  assert.ok(!request.body.includes("<test>"));
  assert.ok(!request.body.includes("transaction_id"));
  assert.ok((/<text>([^<]+)<\/text>/.exec(request.body)?.[1].length || 0) <= 70);
  assert.match(token, /^nikita-sms-v1\.\d{13}\.996555123456\.[a-f0-9]{32}\.[a-f0-9]{64}$/);
  assert.equal(verifyNikitaSmsCode(secret, "NktaSushiKG", token, request.code).valid, true);
  assert.equal(verifyNikitaSmsCode(secret, "DaanaSushKG", token, request.code).valid, false);
  assert.equal(verifyNikitaSmsCode(secret + "changed", "NktaSushiKG", token, request.code).valid, false);
  assert.equal(verifyNikitaSmsCode(secret, "NktaSushiKG", token.replace("996555123456", "996555123457"), request.code).valid, false);
  assert.equal(verifyNikitaSmsCode(secret, "NktaSushiKG", token, "invalid").status, "14");
  const wrongCode = String((Number(request.code) + 1) % 1_000_000).padStart(6, "0");
  assert.equal(verifyNikitaSmsCode(secret, "NktaSushiKG", token, wrongCode).status, "14");
});

test("codes expire after five minutes and repeated sends have distinct salted digests", async (context) => {
  const requests = captureSms(context);
  let now = 1_790_000_000_000;
  context.mock.method(Date, "now", () => now);
  const first = await sendNikitaSmsCode(options);
  const second = await sendNikitaSmsCode({ ...options, transactionId: "another-transaction" });
  assert.notEqual(first, second);
  assert.notEqual(requests[0].id, requests[1].id);
  now += 299_999;
  assert.equal(verifyNikitaSmsCode(secret, "NktaSushiKG", first, requests[0].code).valid, true);
  now += 1;
  assert.equal(verifyNikitaSmsCode(secret, "NktaSushiKG", first, requests[0].code).status, "13");
  assert.equal(verifyNikitaSmsCode(secret, "NktaSushiKG", "nikita-sms-v1.broken", "123456").status, "12");
});

test("missing XML credentials, a short secret or an invalid phone cannot use the generic OTP sender", async (context) => {
  const requests = captureSms(context);
  for (const changes of [{ login: "" }, { password: "" }, { secret: "short" }, { phone: "+79991234567" }]) {
    await assert.rejects(sendNikitaSmsCode({ ...options, ...changes }), NikitaSmsError);
  }
  assert.equal(requests.length, 0);
});

for (const status of ["2", "3", "4", "5", "7", "9", "10", "11"]) {
  test(`Nikita status ${status} rejects the send without a fallback or an automatic retry`, async (context) => {
    let count = 0;
    context.mock.method(globalThis, "fetch", async () => {
      count += 1;
      return new Response(`<response><status>${status}</status></response>`);
    });
    await assert.rejects(sendNikitaSmsCode(options), (error: unknown) =>
      error instanceof NikitaSmsError && error.providerStatus === status);
    assert.equal(count, 1);
  });
}

test("a refused send tells the customer and the server log which Nikita status came back", async (context) => {
  const service = new NikitaOtpService(new ConfigService({
    NIKITA_SMS_LOGIN: options.login,
    NIKITA_SMS_PASSWORD: options.password,
    OTP_HASH_SECRET: secret,
  }));
  const logged: unknown[][] = [];
  context.mock.method(console, "error", (...args: unknown[]) => { logged.push(args); });
  let status = "3";
  context.mock.method(globalThis, "fetch", async () => new Response(`<response><status>${status}</status></response>`));

  await assert.rejects(service.send(options.phone, options.transactionId), { message: "Не удалось отправить SMS (код 3)" });
  assert.deepEqual(logged.at(-1), ["Nikita SMS send failed", { providerStatus: "3", message: "Не удалось отправить SMS" }]);

  status = "7";
  await assert.rejects(service.send(options.phone, options.transactionId), { message: "Проверьте номер телефона" });

  context.mock.method(globalThis, "fetch", async () => new Response("<response><id>x</id></response>"));
  await assert.rejects(service.send(options.phone, options.transactionId), { message: "Не удалось отправить SMS (код нет)" });
  assert.ok(!JSON.stringify(logged).includes(options.password));
});

for (const body of [
  "<html><status>0</status></html>",
  "<response><status>0</status></response>",
  "<response><status>0</status><status>0</status></response>",
  '<!DOCTYPE response [<!ENTITY x "test">]><response><status>0</status></response>',
]) {
  test(`Nikita malformed response is rejected: ${body.slice(0, 35)}`, async (context) => {
    context.mock.method(globalThis, "fetch", async () => new Response(body));
    await assert.rejects(sendNikitaSmsCode(options), NikitaSmsError);
  });
}

test("network errors and failed HTTP responses do not expose credentials", async (context) => {
  context.mock.method(globalThis, "fetch", async () => { throw new Error(options.password); });
  await assert.rejects(sendNikitaSmsCode(options), { message: "Сервис SMS временно недоступен" });
  context.mock.restoreAll();
  context.mock.method(globalThis, "fetch", async () => new Response(options.password, { status: 503 }));
  await assert.rejects(sendNikitaSmsCode(options), { message: "Сервис SMS вернул некорректный ответ" });
});

test("NAKTA website and app service fixes NktaSushiKG even with a shared legacy OTP key", async (context) => {
  const requests = captureSms(context);
  const service = new NikitaOtpService(new ConfigService({
    NIKITA_SMS_LOGIN: options.login,
    NIKITA_SMS_PASSWORD: options.password,
    OTP_HASH_SECRET: secret,
    NIKITA_OTP_API_KEY: "same-legacy-key-for-both-sites",
  }));
  const token = await service.send(options.phone, options.transactionId);
  assert.match(requests[0].body, /<sender>NktaSushiKG<\/sender>/);
  assert.equal((await service.verify(token, requests[0].code)).valid, true);
  assert.equal(requests.length, 1); // Local verification doesn't call the shared provider profile.
});

test("previously sent OTP codes can still be verified during rollout", async (context) => {
  const service = new NikitaOtpService(new ConfigService({ NIKITA_OTP_API_KEY: "legacy-key" }));
  context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://smspro.nikita.kg/api/otp/verify");
    assert.deepEqual(JSON.parse(String(init.body)), { token: "old-provider-token", code: "123456" });
    return Response.json({ status: 0 });
  });
  assert.equal((await service.verify("old-provider-token", "123456")).valid, true);
});
