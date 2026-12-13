import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

async function render(pathname = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request(`http://localhost${pathname}`, { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("server-renders the storefront", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  // Cities follow the regions enabled in the admin panel (Osh when the API cannot be reached).
  assert.match(
    html,
    /<title>Доставка суши и роллов в [^<|]*Оше[^<|]* \| TOTOSUSHI<\/title>/i,
  );
  assert.doesNotMatch(html, /<title>[^<]*Бишкеке и Оше/);
  assert.match(html, /<link rel="canonical" href="https:\/\/naktasushi\.com\/"/i);
  assert.match(html, /application\/ld\+json/i);
  assert.match(html, /"alternateName":\["Toto Sushi","TOTO SUSHI","Тото суши"\]/);
  assert.match(html, /"@type":"Restaurant"/);
  assert.match(html, /"@type":"FAQPage"/);
  // Russian search copy is server-rendered, so crawlers read it without running scripts.
  assert.match(html, /<h2 id="seo-intro-title">Доставка суши и роллов в [^<]*Оше[^<]* — TOTOSUSHI<\/h2>/);
  assert.match(html, /<h3>Частые вопросы<\/h3>/);
  assert.match(html, /<summary>Как заказать суши и роллы в TOTOSUSHI\?<\/summary>/);
  assert.match(html, /href="\/category\/rolly-2"/);
  assert.match(html, /aria-label="TOTOSUSHI"/);
  // The live city catalog is fetched after hydration; SSR renders its loading state.
  assert.match(html, /<nav[^>]*aria-label="Категории меню"/);
  assert.match(html, /<div class="product-grid catalog-skeleton" aria-busy="true" aria-label="Загружаем меню…">/);
  assert.match(html, /Корзина/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton|Your site is taking shape/i);
});

test("server-renders category search copy", async () => {
  const response = await render("/category/rolly-2");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>Роллы с доставкой в [^<|]*Оше[^<|]* \| TOTOSUSHI<\/title>/i);
  assert.match(html, /<link rel="canonical" href="https:\/\/naktasushi\.com\/category\/rolly-2"/i);
  assert.match(html, /<h2 id="seo-intro-title">Роллы с доставкой в [^<]*Оше[^<]*<\/h2>/);
  assert.match(html, /Роллы — основа меню TOTOSUSHI/);
  assert.match(html, /"@type":"BreadcrumbList"/);
  assert.doesNotMatch(html, /<meta name="robots" content="noindex/);
});

test("renders the public legal documents", async () => {
  for (const [pathname, heading] of [
    ["/legal", "Правовая информация"],
    ["/privacy", "Политика конфиденциальности"],
    ["/terms", "Условия использования и заказа"],
    ["/delete-account", "Удаление аккаунта"],
  ]) {
    const response = await render(pathname);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, new RegExp(`<h1[^>]*>${heading}</h1>`, "i"));
    assert.match(html, new RegExp(`<link rel="canonical" href="https://naktasushi\\.com${pathname}"`, "i"));
  }

  const legalResponse = await render("/legal");
  const legalHtml = await legalResponse.text();
  assert.match(legalHtml, /ИП Мусаев Жаныбек Кочкорбаевич/);
  assert.match(legalHtml, /naktasushi@gmail\.com/);
  assert.doesNotMatch(legalHtml, /22309199201100/);
  assert.doesNotMatch(legalHtml, /032-2026-169-3446/);
  assert.match(legalHtml, /Ошская область, Кара-Суйский район, с\. Отуз-Адыр, ул\. Токтогула, дом 4/);
});

test("renders the mobile CAPTCHA bridge", async () => {
  const response = await render("/mobile-captcha");
  assert.equal(response.status, 200);

  const html = await response.text();
  assert.match(html, /Проверка безопасности TOTOSUSHI/);

  const source = await readFile(
    new URL("../app/mobile-captcha/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /window\.ReactNativeWebView\?\.postMessage/);
  assert.match(source, /type:\s*"success"/);
});

test("exposes the frontend healthcheck used by Railway", async () => {
  const response = await render("/api/health");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok", service: "nakta-sushi-web" });
});

test("includes the product, cart and address flows", async () => {
  const [storefront, yandexMap, mapsConfigRoute, serverEnv, envExample, catalog, categoryPage, globals, packageJson, railwayConfig, robots, sitemap, seo] = await Promise.all([
    readFile(new URL("../app/components/Storefront.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/components/YandexDeliveryMap.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/maps-config/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/lib/server-env.ts", import.meta.url), "utf8"),
    readFile(new URL("../.env.example", import.meta.url), "utf8"),
    readFile(new URL("../app/data/catalog.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/category/[slug]/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../railway.json", import.meta.url), "utf8"),
    readFile(new URL("../app/robots.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/sitemap.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/lib/seo.ts", import.meta.url), "utf8"),
  ]);

  assert.match(storefront, /product-modal-\$\{selected\.modalKind/);
  assert.match(storefront, /className="address-modal"/);
  assert.match(storefront, /className="cart-drawer"/);
  assert.match(storefront, /aria-label=\{deliveryType === "pickup" \? t\("Самовывоз"\) : t\("Адрес доставки"\)\}/);
  assert.match(storefront, /pickup-location/);
  assert.match(storefront, /<YandexDeliveryMap/);
  assert.match(storefront, /deliveryLocation/);
  assert.match(storefront, /Заказать сюда/);
  assert.match(storefront, /disabled=\{!deliveryLocation\}/);
  assert.match(yandexMap, /api-maps\.yandex\.ru\/2\.1/);
  assert.doesNotMatch(yandexMap, /key_revision|csp:\s*"202512"/);
  assert.match(yandexMap, /suggest-maps\.yandex\.ru\/v1\/suggest/);
  assert.match(yandexMap, /createPortal/);
  assert.match(yandexMap, /geocodeViaApi/);
  assert.match(yandexMap, /restrictMapArea:\s*config\.bounds/);
  assert.match(yandexMap, /map\.events\.add\("click"/);
  assert.match(yandexMap, /placemark\.events\.add\("dragend"/);
  assert.match(yandexMap, /addressWithoutCity/);
  assert.match(yandexMap, /delivery-map-marker/);
  assert.match(yandexMap, /fitToViewport/);
  assert.equal((yandexMap.match(/new ResizeObserver/g) || []).length, 2);
  assert.match(yandexMap, /pendingCenter/);
  assert.match(yandexMap, /map\?\.setCenter\(point, zoom\);/);
  assert.doesNotMatch(yandexMap, /setCenter\(point, zoom, \{ duration:/);
  assert.match(storefront, /aria-label=\{t\("Очистить адрес"\)\}/);
  assert.doesNotMatch(storefront, /aria-label="Найти адрес"/);
  assert.match(yandexMap, /navigator\.geolocation\.getCurrentPosition/);
  assert.match(yandexMap, /bishkek:[\s\S]*osh:/);
  assert.match(mapsConfigRoute, /YANDEX_MAPS_API_KEY/);
  assert.match(mapsConfigRoute, /YANDEX_SUGGEST_API_KEY/);
  assert.match(mapsConfigRoute, /readServerEnv/);
  assert.match(serverEnv, /globalThis[\s\S]*process\?/);
  assert.match(mapsConfigRoute, /Cache-Control/);
  assert.match(envExample, /YANDEX_MAPS_API_KEY=/);
  assert.match(envExample, /YANDEX_SUGGEST_API_KEY=/);
  assert.match(envExample, /SITE_URL=https:\/\/naktasushi\.com/);
  assert.match(storefront, /composition-modal/);
  assert.match(storefront, /related-actions/);
  assert.match(storefront, /className="product-name-row"/);
  assert.match(storefront, /className="modal-description-header"/);
  assert.match(globals, /\.product-name-row\s*\{[^}]*display:\s*flex/);
  assert.match(globals, /\.modal-description-header\s*\{[^}]*display:\s*flex/);
  assert.match(storefront, /modifier-groups/);
  assert.match(storefront, /Настройте блюдо/);
  assert.match(storefront, /story-progress/);
  assert.match(storefront, /story-progress-segment/);
  assert.match(storefront, /promoPage/);
  assert.match(storefront, /profile-modal\$\{profileSection === "orders" \? " profile-orders-screen"/);
  assert.match(globals, /\.profile-modal\.profile-orders-screen\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*none/);
  assert.match(storefront, /\/auth\/orders\/\$\{encodeURIComponent\(selectedProfileOrder\.id\)\}\/cancel/);
  assert.match(storefront, />\{t\("Отменить заказ"\)\}<\/button>/);
  assert.match(storefront, /После отмены восстановить заказ не получится\./);
  assert.match(globals, /\.order-cancel-confirm/);
  assert.doesNotMatch(storefront, /auth-roskachestvo-banner/);
  assert.match(storefront, /searchOpen/);
  assert.match(storefront, /Что ищем\?/);
  assert.match(storefront, /b92972a55683d636714fea75d11469ce/);
  assert.match(storefront, /2720f66e5f628289ea1c761222a24eb4/);
  assert.match(storefront, /1ebd0558c6daa570f029071ce7bb1648/);
  assert.match(storefront, /30_000/);
  assert.match(storefront, /5_000/);
  assert.match(storefront, /row\.scrollTo\(\{ left: index \* 132, behavior: "smooth" \}\)/);
  assert.match(storefront, /writeOverlayQuery/);
  assert.match(storefront, />\{t\("Комплектация"\)\}<\/button>/);
  assert.match(storefront, /Увеличить количество/);
  assert.match(storefront, /NEXT_PUBLIC_API_URL/);
  assert.match(storefront, /https:\/\/losos-production\.up\.railway\.app\/api/);
  assert.match(storefront, /cartLineKey/);
  assert.match(storefront, /selectedModifiersForCart/);
  assert.match(storefront, /line\.modifiers/);
  assert.match(storefront, /className="checkout-drawer"/);
  assert.match(storefront, /className="checkout-address-card"/);
  assert.match(storefront, /className="checkout-recipient-card"/);
  assert.match(storefront, /className="checkout-total-block"/);
  assert.match(storefront, /paymentMethod: "cash"/);
  assert.match(globals, /\.checkout-footer \{ position: absolute;/);
  assert.match(storefront, /className="phone-auth-modal"/);
  assert.match(storefront, /Войдите или зарегистрируйтесь/);
  assert.match(storefront, /<TurnstileWidget/);
  assert.match(storefront, /import \{ Icon \} from "@mdi\/react"/);
  assert.doesNotMatch(storefront, /import Icon from "@mdi\/react"/);
  assert.doesNotMatch(storefront, /WhatsApp/i);
  assert.doesNotMatch(storefront, /\/auth\/whatsapp\//);
  assert.match(storefront, /mdiShoppingOutline/);
  assert.match(storefront, /mdiLogout/);
  assert.match(storefront, />\{t\("Выйти "\)\}/);
  assert.match(storefront, /PHONE_AUTH_SESSION_STORAGE_KEY/);
  assert.match(storefront, /className="cart-kit-modal"/);
  assert.match(storefront, /kitItems: cartKitItems\.map/);
  assert.match(storefront, /setKitAdjustments/);
  assert.match(storefront, /selectedKitQuantity\(item\.quantity, kitAdjustments\[item\.id\]\)/);
  assert.match(storefront, /orderingClosed \? t\("Закрыто"\) : t\("Далее"\)/);
  assert.match(storefront, /className="delivery-info-sheet"/);
  assert.match(storefront, /setDeliveryInfoOpen\(true\)/);
  assert.match(storefront, /freeDeliveryThreshold/);
  assert.match(storefront, /address-panel-expanded/);
  assert.match(globals, /\.address-panel\.address-panel-expanded \{ flex-basis: min\(520px, 64dvh\); height: min\(520px, 64dvh\); \}/);
  assert.equal(JSON.parse(railwayConfig).build.buildCommand, "npm run build");
  assert.equal(JSON.parse(railwayConfig).deploy.startCommand, "npm start");
  assert.equal(JSON.parse(railwayConfig).deploy.healthcheckPath, "/api/health");
  assert.ok(
    storefront.indexOf('orderingClosed ? "Закрыто" : "Далее"') < storefront.indexOf('className="phone-auth-modal"'),
    "SMS authorization must follow the cart",
  );
  assert.ok(
    storefront.indexOf('className="phone-auth-modal"') < storefront.indexOf('className="checkout-drawer"'),
    "checkout must open after SMS authorization",
  );
  assert.doesNotMatch(storefront, /className=\{`checkout-phone-auth/);
  assert.match(storefront, /submitOrder/);
  assert.match(storefront, /idempotencyKey/);
  assert.match(storefront, /fetch\(`\$\{orderApiUrl\}\/orders`/);
  assert.match(storefront, /setCatalogSnapshot\(\{ region: regionSlug, categories: nextCategories, error: "" \}\)/);
  assert.match(storefront, /setRegionalPromotions\(null\)/);
  assert.match(storefront, /STOREFRONT_STORAGE_KEY/);
  assert.match(storefront, /parseStoredStorefrontState/);
  assert.match(storefront, /window\.localStorage\.getItem/);
  assert.match(storefront, /window\.localStorage\.setItem/);
  assert.match(storefront, /value\.regionSlug !== regionSlug/);
  assert.match(storefront, /candidate\.quantity === undefined \? 1 : candidate\.quantity/);
  assert.match(storefront, /\$\{modifier\.groupId\}:\$\{modifier\.itemId\}:\$\{modifier\.quantity\}/);
  assert.match(storefront, /modifier\.price \* modifier\.quantity/);
  assert.match(storefront, /quantity: modifier\.quantity/);
  assert.match(storefront, /changeModifierQuantity/);
  assert.match(storefront, /modifierQuantity >= maximumQuantity/);
  assert.match(storefront, /MAX_MODIFIER_ITEM_QUANTITY = 99/);
  assert.match(storefront, /MAX_MODIFIER_UNITS = 500/);
  assert.match(storefront, /modifier\.priceScope === "per-product" \? productQuantity : 1/);
  assert.match(storefront, /priceScope: group\.priceScope \?\? "per-product"/);
  assert.match(storefront, /configuredProductTotal/);
  assert.match(storefront, /selectedModifierUnits >= MAX_MODIFIER_UNITS/);
  assert.match(storefront, /alreadySelected \? \{\} : \{ \[itemId\]: 1 \}/);
  assert.match(storefront, /Object\.values\(groupSelections\)\.filter\(\(quantity\) => quantity > 0\)\.length/);
  assert.match(storefront, /group\.required && selectedItems < minimumSelections/);
  assert.match(storefront, /modifier\.itemName\} ×\{modifier\.quantity\}/);
  assert.match(storefront, /`\$\{modifier\.itemName\} ×\$\{modifier\.quantity\}`/);
  assert.match(storefront, /group\.presentation \?\? "rows"/);
  assert.match(storefront, /modifier-presentation-\$\{presentation\}/);
  assert.match(storefront, /setUtensilsCount\(restored\.utensilsCount\)/);
  assert.match(storefront, /utensilsCount: Math\.min\(20, Math\.max\(0, utensilsCount\)\)/);
  assert.match(storefront, /disabled=\{noUtensils \|\| utensilsCount >= 20\}/);
  assert.match(storefront, /isValidDeliveryCoordinates/);
  assert.match(storefront, /value\[0\] >= -90/);
  assert.match(storefront, /value\[0\] <= 90/);
  assert.match(storefront, /value\[1\] >= -180/);
  assert.match(storefront, /value\[1\] <= 180/);
  assert.match(storefront, /setDeliveryLocation\(restored\.deliveryLocation\)/);
  assert.match(storefront, /latitude: deliveryLocation\.coordinates\[0\]/);
  assert.match(storefront, /longitude: deliveryLocation\.coordinates\[1\]/);
  assert.match(storefront, /\(quantity as number\) > 20/);
  assert.match(storefront, /quantity: Math\.min\(20, Math\.max\(1, line\.quantity\)\)/);
  assert.match(storefront, /quantity: Math\.min\(20, line\.quantity \+ quantity\)/);
  assert.match(storefront, /disabled=\{modalQuantity >= 20\}/);
  assert.match(storefront, /disabled=\{line\.quantity >= 20\}/);
  assert.match(storefront, /if \(product\.available === false\) return/);
  assert.match(storefront, /product\.available === false \|\| !Number\.isInteger\(quantity\)/);
  assert.match(storefront, /aria-disabled=\{product\.available === false\}/);
  assert.match(storefront, /item\.slug === productSlug && item\.available !== false/);
  assert.match(storefront, /disabled=\{selected\.available === false \|\| !modifiersComplete\}/);
  assert.match(storefront, /className="footer-app-link footer-app-nakta"/);
  assert.match(storefront, /\{footerPhone\}<\/a>/);
  assert.doesNotMatch(storefront, /musaev\.janybek\.kg@gmail\.com/);
  assert.match(storefront, /format\(value\) \+ t\(" сом"\)/);
  assert.match(storefront, /const cartLocation = address\.trim\(\)/);
  assert.match(storefront, /const cartKitItems = useMemo\(\(\) => aggregateProductKitItems\(/);
  assert.match(storefront, /if \(mode === "cart"\) \{\s*return <img src=\{product\.image\}/);
  assert.match(catalog, /hity-prodaz-2/);
  assert.match(catalog, /Соус сладкий васаби/);
  assert.match(catalog, /"Зелёный", 590/);
  assert.match(catalog, /b8d03d4e8617466336260d917af4f21b/);
  assert.match(catalog, /f449b42a119d8d82dbaf4ec023d4bd95/);
  assert.match(catalog, /Основной соус/);
  assert.match(catalog, /selectionType:\s*"single"/);
  assert.match(catalog, /modalKind:\s*"simple"/);
  assert.match(catalog, /productMetaByName\[name\]/);
  assert.match(catalog, /available:\s*false/);
  assert.match(catalog, /liveProductImages\[name\] \|\| image/);
  assert.match(catalog, /3d9ab65a9c04e36fc93b2c615bf2834c/);
  assert.match(catalog, /116ebec73cfa9103dd9332b8438cd9e1/);
  assert.ok(catalog.indexOf('"Поке спайси с лососем", 890') < catalog.indexOf('"Поке с тунцом", 795'));
  assert.match(storefront, /title: "Нашли для вас"/);
  assert.match(storefront, /const promotionsToStories = \(promotions: Promotion\[\]\)/);
  assert.doesNotMatch(storefront, /promotionArtifactTitles|reconcilePromotions/);
  assert.match(storefront, /if \(mode === "detail"\) \{\s*return <img src=\{product\.image\}/);
  assert.match(storefront, /if \(mode === "related"\) \{\s*return <img src=\{product\.image\}/);
  assert.match(categoryPage, /categorySlug=\{slug\}/);
  assert.match(categoryPage, /generateMetadata/);
  assert.match(categoryPage, /BreadcrumbList/);
  assert.match(robots, /disallow:\s*\["\/admin", "\/api\/"\]/);
  assert.match(robots, /sitemap:\s*absoluteUrl\("\/sitemap\.xml"\)/);
  assert.match(sitemap, /getSeoCategories/);
  assert.match(sitemap, /priority:\s*0\.8/);
  assert.match(seo, /process\.env\.SITE_URL/);
  assert.match(globals, /\.product-modal\s*\{[^}]*width:\s*min\(1160px[^}]*height:\s*min\(920px/);
  assert.match(globals, /\.modal-info\s*\{[^}]*scrollbar-width:\s*none/);
  assert.match(globals, /\.related-row\s*\{[^}]*gap:\s*16px/);
  assert.match(globals, /\.product-modal-simple\s*\{[^}]*width:\s*min\(905px/);
  assert.match(globals, /\.product-modal-simple \.modal-description\s*\{\s*height:\s*74px/);
  assert.match(globals, /white-space:\s*normal/);
  assert.match(globals, /url\("\/api\/inter\/cyrillic"\)/);
  assert.match(globals, /\.delivery-header\s*\{[^}]*top:\s*12px/);
  assert.match(globals, /\.category-nav\s*\{[^}]*top:\s*82px/);
  assert.match(globals, /\.footer\s*\{[^}]*background:\s*var\(--orange\)/);
  assert.match(globals, /\.cart-drawer\[data-filled="true"\]\s*\{[^}]*width:\s*min\(816px/);
  assert.match(globals, /\.modal-buy\s*\{[^}]*height:\s*56px[^}]*grid-template-columns:\s*142px/);
  assert.match(globals, /\.chopsticks-icon\s*\{/);
  assert.match(storefront, /className="trash-icon"/);
  assert.match(globals, /\.checkout-drawer\s*\{/);
  assert.match(globals, /\.checkout-submit\s*\{/);
  assert.match(globals, /\.delivery-info-sheet\s*\{/);
  assert.match(globals, /\.address-panel\.address-panel-expanded\s*\{/);
  assert.match(storefront, /draftAddress\.trim\(\) && !deliveryLocation \? " address-panel-expanded"/);
  assert.match(globals, /\.pickup-map-marker\s*\{[^}]*width:\s*38px[^}]*height:\s*56px/);
  assert.match(globals, /\.store-shell\s*\{[^}]*width:\s*min\(1280px/);
  assert.match(globals, /\.delivery-header\s*\{[^}]*position:\s*sticky[^}]*z-index:\s*25/);
  assert.match(globals, /\.delivery-header::after\s*\{[^}]*position:\s*absolute[^}]*background:\s*#fff/);
  assert.match(globals, /\.product-image-wrap img\s*\{[^}]*width:\s*100%[^}]*height:\s*100%/);
  assert.match(globals, /\.product-image-wrap::after\s*\{\s*content:\s*none/);
  assert.match(globals, /grid-template-columns:\s*repeat\(auto-fill, minmax\(180px, 1fr\)\)/);
  assert.match(globals, /\.catalog\s*\{[^}]*width:\s*min\(1216px,\s*calc\(100%\s*-\s*64px\)\)/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  assert.match(packageJson, /"build":\s*"next build"/);
  assert.match(packageJson, /"start":\s*"next start"/);
  assert.match(packageJson, /"build:vinext":\s*"vinext build"/);
  await assert.rejects(access(new URL("../app/_sites-preview", import.meta.url)));
});

test("admin exposes the current operations workspace", async () => {
  const [admin, adminCss, navigation, ordersWorkspace, settings] = await Promise.all([
    readFile(new URL("../app/admin/AdminApp.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/admin/admin.css", import.meta.url), "utf8"),
    readFile(new URL("../app/admin/AdminNavigation.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/admin/OrdersWorkspace.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/admin/SettingsWorkspace.tsx", import.meta.url), "utf8"),
  ]);
  for (const label of ["Заказы", "Аналитика", "Товары", "Категории", "Пользователи", "Акции", "Настройки", "Персонал"]) assert.ok(navigation.includes(label));
  assert.match(navigation, /TOTOSUSHI/);
  assert.match(navigation, /src="\/admin\/app-icon\.png"/);
  assert.match(navigation, /onClick=\{onLogout\}[\s\S]*?Выйти/);
  assert.doesNotMatch(navigation, /LoyaltyCenter|Лояльность|FinanceWorkspace|Финансы/);
  assert.match(admin, /useState<AdminSection>\("orders"\)/);
  assert.match(admin, /section\s*===\s*"orders"[\s\S]*?<OrdersWorkspace/);
  assert.match(admin, /section\s*===\s*"users"[\s\S]*?<UsersWorkspace/);
  assert.match(admin, /section\s*===\s*"settings"[\s\S]*?<SettingsWorkspace/);
  assert.match(admin, /request<Region\[]>\("\/admin\/settings"\)/);
  assert.doesNotMatch(admin, /admin-notification-button|mdiBellOutline/);
  assert.match(ordersWorkspace, /request<OrdersResponse>\(`\/admin\/orders\?\$\{query\}`\)/);
  assert.match(ordersWorkspace, /`\/admin\/orders\/\$\{order\.id\}\/status`/);
  assert.match(ordersWorkspace, /`\/admin\/orders\/\$\{kitDraft\.orderId\}\/kit`/);
  assert.match(ordersWorkspace, /Состав заказа/);
  assert.match(ordersWorkspace, /Сохранить комплектацию/);
  assert.doesNotMatch(ordersWorkspace, /Новый заказ/);
  assert.match(settings, /Бесплатная доставка от/);
  assert.match(settings, /\/admin\/edu-pos\/sync-menu/);
  assert.match(settings, /\/admin\/pickup-locations\/resolve-map-link/);
  assert.match(adminCss, /body:has\(\.admin-root\)/);
  assert.match(adminCss, /@media \(prefers-reduced-motion: reduce\)/);
  await assert.rejects(access(new URL("../app/admin/LoyaltyCenter.tsx", import.meta.url)));
});

test("public storefront and API omit legacy financial rewards", async () => {
  const [
    storefront,
    globals,
    catalog,
    catalogApi,
    phoneAuthController,
    phoneAuthDto,
    phoneAuthService,
    ordersService,
    orderPricing,
    orderItem,
    adminController,
  ] = await Promise.all([
    readFile(new URL("../app/components/Storefront.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../app/data/catalog.ts", import.meta.url), "utf8"),
    readFile(new URL("../server/src/catalog/catalog.service.ts", import.meta.url), "utf8"),
    readFile(new URL("../server/src/auth/phone-auth.controller.ts", import.meta.url), "utf8"),
    readFile(new URL("../server/src/auth/phone-auth.dto.ts", import.meta.url), "utf8"),
    readFile(new URL("../server/src/auth/phone-auth.service.ts", import.meta.url), "utf8"),
    readFile(new URL("../server/src/orders/orders.service.ts", import.meta.url), "utf8"),
    readFile(new URL("../server/src/orders/order-pricing.ts", import.meta.url), "utf8"),
    readFile(new URL("../server/src/orders/order-item.entity.ts", import.meta.url), "utf8"),
    readFile(new URL("../server/src/admin/admin.controller.ts", import.meta.url), "utf8"),
  ]);

  assert.doesNotMatch(
    storefront,
    /RewardsWithdrawalDialog|rewardWithdrawal|rewardCancelTarget|ProfileNft|\bnaktaCoins\b|NAKTA Coin|product-nakta-badge|\/auth\/(?:coins|nfts)\//i,
  );
  assert.doesNotMatch(
    storefront,
    /Кешбэк до 100%|e258569da4e992205d8f3ae006d151eb|ce627f513c731ba28069085078e433dc/i,
  );
  assert.doesNotMatch(
    globals,
    /\.(?:product-nakta|modal-nakta|profile-nft|reward-withdrawal|profile-cancel-withdrawal)/i,
  );
  assert.doesNotMatch(catalog, /\bnaktaCoins\b|Кешбэк до 100%|c9d2f34588567ee37d2fa4a7c937821a/i);

  const hiddenRegionFields = catalogApi.slice(
    catalogApi.indexOf("const hiddenRegionFields"),
    catalogApi.indexOf("const publicRegion"),
  );
  assert.ok(hiddenRegionFields.length > 0);
  for (const field of ["footerCompanyName", "footerLegalInfo", "nftRewardEveryOrders", "nftMetadataUri"]) {
    assert.match(hiddenRegionFields, new RegExp(`"${field}"`));
  }
  assert.equal((catalogApi.match(/\(\[key\]\) => key !== "naktaCoins"/g) ?? []).length, 2);
  const regionsApi = catalogApi.slice(catalogApi.indexOf("  async regions()"), catalogApi.indexOf("  async categories("));
  assert.match(regionsApi, /regions\.map\(async \(region\)/);
  assert.match(regionsApi, /\.\.\.publicRegion\(region\)/);
  assert.doesNotMatch(regionsApi, /\.\.\.region\b/);
  assert.match(catalogApi, /return promotions\.filter\(\(promotion\) => !isLegacyFinancialPromotion\(promotion\)\)/);

  assert.doesNotMatch(
    phoneAuthController,
    /@Post\("(?:coins\/withdraw|coins\/withdrawals\/:id\/cancel|nfts\/:id\/withdraw|nfts\/:id\/withdrawal\/cancel)"\)/,
  );
  assert.doesNotMatch(phoneAuthDto, /WithdrawNftDto|WithdrawNaktaCoinsDto|walletAddress/);
  const profileStart = phoneAuthService.indexOf("  async profile(");
  const profileEnd = phoneAuthService.indexOf("  async orderDetails(", profileStart);
  assert.ok(profileStart >= 0 && profileEnd > profileStart);
  const profileApi = phoneAuthService.slice(profileStart, profileEnd);
  assert.match(profileApi, /currentOrders[\s\S]*orderHistory/);
  assert.doesNotMatch(
    profileApi,
    /\bnaktaCoins\b|naktaCoinHistory|naktaCoinTransactions|naktaCoinWithdrawals|\bnfts\b/,
  );

  const publicOrderStart = ordersService.indexOf("function publicOrder(");
  const publicOrderEnd = ordersService.indexOf("@Injectable()", publicOrderStart);
  assert.ok(publicOrderStart >= 0 && publicOrderEnd > publicOrderStart);
  const publicOrderApi = ordersService.slice(publicOrderStart, publicOrderEnd);
  assert.match(publicOrderApi, /id: order\.id[\s\S]*orderNumber: order\.orderNumber[\s\S]*posProgress/);
  assert.doesNotMatch(publicOrderApi, /\bphone\b|customerName|address|\bitems\b|naktaCoins|idempotencyKey/);
  assert.equal((ordersService.match(/return publicOrder\(/g) ?? []).length, 3);
  assert.doesNotMatch(orderPricing, /\bnaktaCoins\b|totalNaktaCoins|NAKTA Coin/);
  const snapshotStart = orderItem.indexOf("export type OrderModifierSnapshot");
  const snapshotEnd = orderItem.indexOf('@Entity("order_items")', snapshotStart);
  assert.ok(snapshotStart >= 0 && snapshotEnd > snapshotStart);
  assert.doesNotMatch(orderItem.slice(snapshotStart, snapshotEnd), /\bnaktaCoins\b|totalNaktaCoins/);
  assert.doesNotMatch(
    adminController,
    /loyalty\/overview|customers\/:phone\/rewards\/adjust|nft-withdrawals|coin-withdrawals/,
  );

  await Promise.all([
    assert.rejects(access(new URL("../app/components/RewardsWithdrawalDialog.tsx", import.meta.url))),
    assert.rejects(access(new URL("../app/components/LegalOperatorDetails.tsx", import.meta.url))),
    assert.rejects(access(new URL("../public/nakta-coin.png", import.meta.url))),
  ]);
});

test("NestJS and PostgreSQL project files are present", async () => {
  const [moduleSource, compose, orderSource] = await Promise.all([
    readFile(new URL("../server/src/app.module.ts", import.meta.url), "utf8"),
    readFile(new URL("../docker-compose.yml", import.meta.url), "utf8"),
    readFile(new URL("../server/src/orders/orders.service.ts", import.meta.url), "utf8"),
  ]);
  assert.match(moduleSource, /type:\s*"postgres"/);
  assert.match(compose, /postgres:16-alpine/);
  assert.match(orderSource, /orders\.save/);
});
