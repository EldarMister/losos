require("reflect-metadata");
const assert = require("node:assert/strict");
const test = require("node:test");
const { BadRequestException, Global, Module } = require("@nestjs/common");
const { NestFactory } = require("@nestjs/core");
const { DataSource } = require("typeorm");
const { PGlite } = require("@electric-sql/pglite");
const sharp = require("sharp");
const { AdminService } = require("../dist/admin/admin.service");
const { MediaModule } = require("../dist/media/media.module");
const { MediaService } = require("../dist/media/media.service");
const { AddMediaFiles1785016000000 } = require("../dist/migrations/1785016000000-AddMediaFiles");

const ORIGIN = "https://api.example.test";
const MEDIA_URL = /^https:\/\/api\.example\.test\/api\/media\/[a-f0-9]{32}\.webp$/;

async function dataUrl(width, height) {
  const png = await sharp({ create: { width, height, channels: 3, background: "#f84901" } }).png().toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

async function database() {
  const pg = new PGlite();
  const db = { query: async (sql, params) => (await pg.query(sql, params)).rows };
  await new AddMediaFiles1785016000000().up(db);
  return { pg, db };
}

process.env.MEDIA_PUBLIC_BASE_URL = ORIGIN;

test("GET /api/media/:file serves stored images with immutable caching", async () => {
  const { pg, db } = await database();
  let app;
  try {
    class TestDatabaseModule {}
    Global()(TestDatabaseModule);
    Module({ providers: [{ provide: DataSource, useValue: db }], exports: [DataSource] })(TestDatabaseModule);
    class TestModule {}
    Module({ imports: [TestDatabaseModule, MediaModule] })(TestModule);
    app = await NestFactory.create(TestModule, { logger: false });
    app.setGlobalPrefix("api");
    await app.listen(0, "127.0.0.1");
    const base = await app.getUrl();

    const url = await app.get(MediaService).storeInlineImage(await dataUrl(1000, 1000), "product");
    assert.match(url, MEDIA_URL);
    const path = new URL(url).pathname;

    const response = await fetch(base + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/webp");
    assert.equal(response.headers.get("cache-control"), "public, max-age=31536000, immutable");
    const body = Buffer.from(await response.arrayBuffer());
    assert.equal((await sharp(body).metadata()).width, 800);

    const repeat = await fetch(base + path + "?nakta_image_retry=1", { headers: { "If-None-Match": response.headers.get("etag") } });
    assert.equal(repeat.status, 304);

    assert.equal((await fetch(base + "/api/media/" + "0".repeat(32) + ".webp")).status, 404);
    assert.equal((await fetch(base + "/api/media/not-a-file.png")).status, 404);
  } finally {
    if (app) await app.close();
    await pg.close();
  }
});

test("admin saves store picked photos as media files and keep links", async () => {
  const { pg, db } = await database();
  try {
    const media = new MediaService(db);
    const region = { id: 1, slug: "osh", menuSourceRegionSlug: null, promotionSourceRegionSlug: null, freeKitItems: [] };
    const category = { id: 3, slug: "rolls", title: "Роллы", image: "", imageHidden: false, sortOrder: 0, region };
    const product = {
      id: 9, slug: "roll", name: "Ролл", price: 500, oldPrice: null, image: "https://cdn.example.test/roll.jpg",
      available: true, posAvailable: true, kitItems: [], modifierGroups: [], category,
    };
    const store = {
      findOne: async () => null,
      create: (value) => ({ id: 7, ...value }),
      save: async (value) => value,
    };
    const service = new AdminService(
      { ...store, findOne: async () => region, manager: { transaction: async (run) => run({ query: async () => [], getRepository: () => ({ ...store, findOne: async () => ({ ...region }) }) }) } },
      undefined,
      { ...store, findOne: async ({ where }) => (where.id ? { ...category } : null) },
      { ...store, findOne: async () => structuredClone(product) },
      store,
      undefined,
      undefined,
      undefined,
      media,
    );

    const promotion = await service.createPromotion({ regionSlug: "osh", title: "Акция", image: ` ${await dataUrl(3000, 1500)}`, cta: "", ctaUrl: "", enabled: true, sortOrder: 0 });
    assert.match(promotion.image, MEDIA_URL);
    const [banner] = await db.query('SELECT width, height FROM "media_files"');
    assert.deepEqual([banner.width, banner.height], [1600, 800]);

    const createdCategory = await service.createCategory({ regionSlug: "osh", title: "Сеты", image: await dataUrl(2400, 1200), sortOrder: 0 });
    assert.match(createdCategory.image, MEDIA_URL);
    assert.equal((await service.updateCategory(3, { image: "https://cdn.example.test/cover.jpg" })).image, "https://cdn.example.test/cover.jpg");

    const modifierImage = await dataUrl(900, 900);
    const updated = await service.updateProduct(9, {
      image: await dataUrl(1600, 1600),
      modifierGroups: [{ id: "sauce", title: "Соус", selectionType: "single", required: false, items: [
        { id: "spicy", name: "Острый", price: 0, image: modifierImage },
        { id: "none", name: "Без соуса", price: 0, image: "" },
      ] }],
    });
    assert.match(updated.image, MEDIA_URL);
    assert.match(updated.modifierGroups[0].items[0].image, MEDIA_URL);
    assert.equal(updated.modifierGroups[0].items[1].image, "");

    const region2 = await service.updateRegion(1, { freeKitItems: [{ id: "wasabi", name: "Васаби", image: modifierImage, defaultQuantity: 1, enabled: true }] });
    assert.equal(region2.freeKitItems[0].image, updated.modifierGroups[0].items[0].image, "the same picture is stored once");

    const sizes = await db.query('SELECT width, height FROM "media_files" ORDER BY width');
    assert.deepEqual(sizes.map((row) => [row.width, row.height]), [[400, 400], [800, 800], [1200, 600], [1600, 800]]);

    await assert.rejects(service.updateCategory(3, { image: "data:image/png;base64,bm90IGFuIGltYWdl" }), BadRequestException);
  } finally {
    await pg.close();
  }
});
