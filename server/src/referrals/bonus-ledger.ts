import { BadRequestException } from "@nestjs/common";
import { createHash, createHmac, randomInt } from "node:crypto";
import type { EntityManager } from "typeorm";

export type BonusTransactionType =
  | "referral_reward"
  | "welcome_bonus"
  | "order_payment"
  | "order_refund"
  | "admin_adjustment";

export type ReferralSettings = {
  enabled: boolean;
  referrerBonus: number;
  inviteeBonus: number;
  minOrderAmount: number;
  maxBonusPaymentPercent: number;
  updatedBy: string;
  updatedAt: Date | string | null;
};

export const DEFAULT_REFERRAL_SETTINGS: ReferralSettings = {
  enabled: true,
  referrerBonus: 20,
  inviteeBonus: 0,
  minOrderAmount: 500,
  maxBonusPaymentPercent: 50,
  updatedBy: "",
  updatedAt: null,
};

type Queryable = Pick<EntityManager, "query">;

// No 0/O or 1/I: codes are read aloud and typed from screenshots.
const REFERRAL_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const REFERRAL_CODE_LENGTH = 6;

export function generateReferralCode() {
  let code = "";
  for (let index = 0; index < REFERRAL_CODE_LENGTH; index += 1) {
    code += REFERRAL_CODE_ALPHABET[randomInt(REFERRAL_CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeReferralCode(value: unknown) {
  return typeof value === "string" ? value.toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
}

export function maxBonusPayment(subtotal: number, settings: Pick<ReferralSettings, "maxBonusPaymentPercent">) {
  if (!Number.isSafeInteger(subtotal) || subtotal <= 0) return 0;
  return Math.floor((subtotal * Math.min(100, Math.max(0, settings.maxBonusPaymentPercent))) / 100);
}

export function maskPhone(phone: string) {
  const country = phone.startsWith("+996") ? "+996" : phone.startsWith("+7") ? "+7" : phone.slice(0, 3);
  const tail = phone.replace(/\D/g, "").slice(-4);
  return `${country} ••• •• ${tail.slice(0, 2)} ${tail.slice(2)}`;
}

/**
 * Stable pseudonym for a deleted customer's phone. Ledger rows of other
 * customers keep it so a deleted and re-registered number cannot earn the
 * same referral reward twice, without storing the number itself.
 */
export function referralPhoneFingerprint(phone: string) {
  const secret = process.env.OTP_HASH_SECRET;
  const digest = secret && secret.length >= 32
    ? createHmac("sha256", secret).update(`referral-phone:${phone}`).digest("hex")
    : createHash("sha256").update(`referral-phone:${phone}`).digest("hex");
  return `h:${digest.slice(0, 48)}`;
}

/** Replaces a deleted customer's phone in other customers' bonus history. */
export async function anonymizeReferralPhone(manager: Queryable, phone: string) {
  await manager.query(
    `UPDATE "bonus_transactions" SET "relatedPhone" = $2 WHERE "relatedPhone" = $1`,
    [phone, referralPhoneFingerprint(phone)],
  );
}

export async function hasEarnedReferralReward(manager: Queryable, inviteePhone: string) {
  const [row] = await manager.query(`
    SELECT 1 FROM "bonus_transactions"
    WHERE ("type" = 'referral_reward' AND "relatedPhone" = ANY($1::varchar[]))
       OR ("type" = 'welcome_bonus' AND "phone" = $2)
    LIMIT 1
  `, [[inviteePhone, referralPhoneFingerprint(inviteePhone)], inviteePhone]);
  return Boolean(row);
}

export async function readReferralSettings(db: Queryable): Promise<ReferralSettings> {
  const [row] = await db.query(`
    SELECT "enabled", "referrerBonus", "inviteeBonus", "minOrderAmount", "maxBonusPaymentPercent", "updatedBy", "updatedAt"
    FROM "referral_settings" WHERE "id" = 1
  `) as Array<ReferralSettings>;
  return row ? { ...DEFAULT_REFERRAL_SETTINGS, ...row } : { ...DEFAULT_REFERRAL_SETTINGS };
}

/**
 * Applies one ledger entry and the matching balance change. The account row is
 * locked first so concurrent spends cannot overdraw it. Returns false when the
 * entry already exists (an idempotent retry) or the account no longer exists.
 */
export async function applyBonusDelta(
  manager: Queryable,
  entry: {
    phone: string;
    type: BonusTransactionType;
    delta: number;
    description: string;
    orderId?: string | null;
    relatedPhone?: string | null;
    actorName?: string | null;
  },
) {
  if (!Number.isSafeInteger(entry.delta) || entry.delta === 0) return false;
  const [account] = await manager.query(
    `SELECT "bonusBalance" FROM "phone_accounts" WHERE "phone" = $1 FOR UPDATE`,
    [entry.phone],
  ) as Array<{ bonusBalance: number }>;
  if (!account) return false;
  const balanceAfter = Number(account.bonusBalance) + entry.delta;
  if (balanceAfter < 0) throw new BadRequestException("Недостаточно бонусов на балансе");
  const inserted = await manager.query(`
    INSERT INTO "bonus_transactions" ("phone", "type", "delta", "balanceAfter", "orderId", "relatedPhone", "description", "actorName")
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT DO NOTHING
    RETURNING "id"
  `, [
    entry.phone,
    entry.type,
    entry.delta,
    balanceAfter,
    entry.orderId ?? null,
    entry.relatedPhone ?? null,
    entry.description.slice(0, 240),
    entry.actorName ?? null,
  ]) as Array<{ id: string }>;
  if (!inserted.length) return false;
  await manager.query(`UPDATE "phone_accounts" SET "bonusBalance" = $2 WHERE "phone" = $1`, [entry.phone, balanceAfter]);
  return true;
}

/** Validates and reserves bonuses for a new order inside its creation transaction. */
export async function assertOrderBonusSpend(
  manager: Queryable,
  phone: string,
  requested: number,
  subtotal: number,
) {
  if (!requested) return 0;
  if (!Number.isSafeInteger(requested) || requested < 0) throw new BadRequestException("Некорректная сумма бонусов");
  const settings = await readReferralSettings(manager);
  const cap = maxBonusPayment(subtotal, settings);
  if (requested > cap) {
    throw new BadRequestException(cap > 0
      ? `Бонусами можно оплатить не более ${cap} сом этого заказа`
      : "Оплата бонусами сейчас недоступна");
  }
  const [account] = await manager.query(
    `SELECT "bonusBalance" FROM "phone_accounts" WHERE "phone" = $1 FOR UPDATE`,
    [phone],
  ) as Array<{ bonusBalance: number }>;
  if (!account) throw new BadRequestException("Войдите в профиль, чтобы оплатить бонусами");
  if (requested > Number(account.bonusBalance)) throw new BadRequestException("Недостаточно бонусов на балансе");
  return requested;
}

/** Returns spent bonuses once when an order is cancelled. Safe to call repeatedly. */
export async function refundCancelledOrderBonus(manager: Queryable, orderId: string) {
  const [order] = await manager.query(
    `SELECT "id", "phone", "orderNumber", "bonusPaid", "status" FROM "orders" WHERE "id" = $1`,
    [orderId],
  ) as Array<{ id: string; phone: string; orderNumber: number; bonusPaid: number; status: string }>;
  if (!order || order.status !== "cancelled" || Number(order.bonusPaid) <= 0) return 0;
  const refunded = await applyBonusDelta(manager, {
    phone: order.phone,
    type: "order_refund",
    delta: Number(order.bonusPaid),
    orderId: order.id,
    description: `Возврат бонусов за отменённый заказ №${order.orderNumber}`,
  });
  return refunded ? Number(order.bonusPaid) : 0;
}

export type ReferralRewardNotice = { phone: string; amount: number; kind: "referrer" | "invitee" };

/**
 * Credits the referral reward when an invited customer's qualifying order is
 * completed. Each invited phone can produce at most one reward.
 */
export async function rewardReferralForCompletedOrder(
  manager: Queryable,
  order: { id: string; phone: string; subtotal: number; orderNumber?: number },
): Promise<ReferralRewardNotice[]> {
  const settings = await readReferralSettings(manager);
  if (!settings.enabled || Number(order.subtotal) < settings.minOrderAmount) return [];
  if (settings.referrerBonus <= 0 && settings.inviteeBonus <= 0) return [];

  const [invitee] = await manager.query(
    `SELECT "phone", "referredByPhone" FROM "phone_accounts" WHERE "phone" = $1 FOR UPDATE`,
    [order.phone],
  ) as Array<{ phone: string; referredByPhone: string | null }>;
  if (!invitee?.referredByPhone) return [];
  if (await hasEarnedReferralReward(manager, invitee.phone)) return [];

  const notices: ReferralRewardNotice[] = [];
  const orderLabel = order.orderNumber ? ` (заказ №${order.orderNumber})` : "";
  if (settings.referrerBonus > 0) {
    const credited = await applyBonusDelta(manager, {
      phone: invitee.referredByPhone,
      type: "referral_reward",
      delta: settings.referrerBonus,
      orderId: order.id,
      relatedPhone: invitee.phone,
      description: `Бонус за приглашённого друга ${maskPhone(invitee.phone)}${orderLabel}`,
    });
    if (!credited) return [];
    notices.push({ phone: invitee.referredByPhone, amount: settings.referrerBonus, kind: "referrer" });
  }
  if (settings.inviteeBonus > 0) {
    const credited = await applyBonusDelta(manager, {
      phone: invitee.phone,
      type: "welcome_bonus",
      delta: settings.inviteeBonus,
      orderId: order.id,
      relatedPhone: invitee.referredByPhone,
      description: `Приветственный бонус по промокоду друга${orderLabel}`,
    });
    if (credited) notices.push({ phone: invitee.phone, amount: settings.inviteeBonus, kind: "invitee" });
  }
  return notices;
}
