import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { NotFoundException } from "@nestjs/common";
import { PGlite } from "@electric-sql/pglite";
import sharp from "sharp";
import {
  decodeInlineImage,
  encodeCatalogImage,
  InvalidImageError,
  isInlineImage,
  mediaPublicOrigin,
} from "../src/media/catalog-image";
import { migrateInlineImages } from "../src/media/inline-image-migration";
import { MediaController } from "../src/media/media.controller";
import { MediaService, storeCatalogImage } from "../src/media/media.service";
import { AddMediaFiles1785016000000 } from "../src/migrations/1785016000000-AddMediaFiles";

const ORIGIN = "https://api.example.test";
const MEDIA_URL = /^https:\/\/api\.example\.test\/api\/media\/[a-f0-9]{32}\.webp$/;

async function photo(width: number, height: number, color = "#f84901") {
  return sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer();
}

async function dataUrl(width: number, height: number, color?: string) {
  return `data:image/png;base64,${(await photo(width, height, color)).toString("base64")}`;
}

async function database() {
  const pg = new PGlite();
  const db = { query: async (sql: string, params?: unknown[]) => (await pg.query(sql, params as never[])).rows as any[] };
  await new AddMediaFiles1785016000000().up(db as never);
  return { pg, db };
}

function withOrigin<T>(run: () => Promise<T>) {
  const previous = process.env.MEDIA_PUBLIC_BASE_URL;
  process.env.MEDIA_PUBLIC_BASE_URL = ORIGIN;
  return run().finally(() => {
    if (previous === undefined) delete process.env.MEDIA_PUBLIC_BASE_URL;
    else process.env.MEDIA_PUBLIC_BASE_URL = previous;
  });
}

test("inline images are recognised and decoded only from base64 data URLs", async () => {
  const inline = await dataUrl(4, 4);
  assert.equal(isInlineImage(inline), true);
  assert.equal(isInlineImage(` ${inline}`), true);
  assert.equal(isInlineImage("https://cdn.example.test/roll.jpg"), false);
  assert.equal(isInlineImage("/og-social-v2.png"), false);
  assert.equal(isInlineImage("data:text/html;base64,PGgxPg=="), false);
  assert.ok(decodeInlineImage(inline).subarray(1, 4).equals(Buffer.from("PNG")));
  assert.throws(() => decodeInlineImage("data:image/png;base64,***"), InvalidImageError);
  assert.throws(() => decodeInlineImage("data:image/png;base64,"), InvalidImageError);
});

test("catalog images are resized for their card and encoded as WEBP", async () => {
  const product = await encodeCatalogImage(await photo(2000, 1000), "product");
  assert.equal(product.contentType, "image/webp");
  assert.deepEqual([product.width, product.height], [800, 400]);
  assert.equal((await sharp(product.data).metadata()).format, "webp");
  assert.match(product.key, /^[a-f0-9]{32}$/);

  const thumbnail = await encodeCatalogImage(await photo(1200, 1600), "thumbnail");
  assert.deepEqual([thumbnail.width, thumbnail.height], [300, 400]);
  const small = await encodeCatalogImage(await photo(120, 90), "promotion");
  assert.deepEqual([small.width, small.height], [120, 90], "small pictures are not enlarged");

  await assert.rejects(encodeCatalogImage(Buffer.from("not an image"), "product"), InvalidImageError);
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
  await assert.rejects(encodeCatalogImage(svg, "product"), InvalidImageError);
});

test("image URLs use the configured public API origin", () => {
  assert.equal(mediaPublicOrigin({ MEDIA_PUBLIC_BASE_URL: "https://api.example.test/api/" }), ORIGIN);
  assert.equal(mediaPublicOrigin({ RAILWAY_PUBLIC_DOMAIN: "losos-production.up.railway.app" }), "https://losos-production.up.railway.app");
  assert.equal(mediaPublicOrigin({ PORT: "4100" }), "http://localhost:4100");
  assert.throws(() => mediaPublicOrigin({ NODE_ENV: "production" }), /MEDIA_PUBLIC_BASE_URL/);
});

test("media files are stored once per content and served with immutable caching", async () => {
  const { pg, db } = await database();
  try {
    const media = new MediaService(db as never);
    const inline = await dataUrl(1600, 1600);
    const url = await withOrigin(() => media.storeInlineImage(inline, "product"));
    assert.match(url, MEDIA_URL);
    assert.equal(await withOrigin(() => media.storeInlineImage(inline, "product")), url);
    assert.equal(await media.storeInlineImage("https://cdn.example.test/a.jpg", "product"), "https://cdn.example.test/a.jpg");
    const [{ count }] = await db.query('SELECT count(*)::int AS count FROM "media_files"');
    assert.equal(count, 1);

    const controller = new MediaController(media);
    const file = url.split("/").pop()!;
    const key = file.replace(".webp", "");
    const response = () => {
      const result = { statusCode: 0, headers: {} as Record<string, string | number>, body: undefined as Buffer | undefined };
      return Object.assign(result, {
        setHeader: (name: string, value: string | number) => { result.headers[name.toLowerCase()] = value; },
        end: (body?: Buffer) => { result.body = body; },
      });
    };
    const ok = response();
    await controller.file(file, undefined, ok);
    assert.equal(ok.statusCode, 200);
    assert.equal(ok.headers["content-type"], "image/webp");
    assert.equal(ok.headers["cache-control"], "public, max-age=31536000, immutable");
    assert.equal(ok.headers.etag, `"${key}"`);
    assert.equal(ok.headers["content-length"], ok.body?.length);
    assert.deepEqual((await sharp(ok.body!).metadata()).width, 800);

    const notModified = response();
    await controller.file(file, `W/"other", "${key}"`, notModified);
    assert.equal(notModified.statusCode, 304);
    assert.equal(notModified.body, undefined);

    await assert.rejects(controller.file("../../etc/passwd", undefined, response()), NotFoundException);
    await assert.rejects(controller.file(`${"0".repeat(32)}.webp`, undefined, response()), NotFoundException);

    await new AddMediaFiles1785016000000().down(db as never);
    const [removed] = await db.query("SELECT to_regclass('media_files') AS name");
    assert.equal(removed.name, null);
  } finally {
    await pg.close();
  }
});

test("inline image migration converts catalog data once and leaves links alone", async () => {
  const { pg, db } = await database();
  try {
    await db.query(`CREATE TABLE categories (id serial PRIMARY KEY, image text NOT NULL DEFAULT '')`);
    await db.query(`CREATE TABLE promotions (id serial PRIMARY KEY, image text NOT NULL)`);
    await db.query(`CREATE TABLE products (id serial PRIMARY KEY, image text NOT NULL, "modifierGroups" jsonb NOT NULL DEFAULT '[]'::jsonb)`);
    await db.query(`CREATE TABLE regions (id serial PRIMARY KEY, "freeKitItems" jsonb)`);
    const dish = await dataUrl(1400, 1400, "#202020");
    const sauce = await dataUrl(900, 900, "#30a030");
    const cover = await dataUrl(2400, 1200, "#3030a0");
    const link = "https://thapl-public.storage.yandexcloud.net/thapl-project172/img/CatalogItem/roll.JPEG";
    await db.query(`INSERT INTO categories (image) VALUES ($1), ($2), ('')`, [cover, link]);
    await db.query(`INSERT INTO promotions (image) VALUES ($1)`, [cover]);
    await db.query(`INSERT INTO products (image, "modifierGroups") VALUES ($1, $2::jsonb), ($3, '[]'::jsonb), ($1, '[]'::jsonb), ($4, '[]'::jsonb)`, [
      dish,
      JSON.stringify([{ id: "sauce", title: "Соус", items: [{ id: "spicy", name: "Острый", price: 0, image: sauce }, { id: "none", name: "Без", price: 0, image: "" }] }]),
      link,
      "data:image/png;base64,bm90IGFuIGltYWdl",
    ]);
    await db.query(`INSERT INTO regions ("freeKitItems") VALUES ($1::jsonb), (NULL)`, [
      JSON.stringify([{ id: "wasabi", name: "Васаби", image: sauce, defaultQuantity: 1 }, { id: "ginger", name: "Имбирь", image: link, defaultQuantity: 1 }]),
    ]);
    const store = (write: boolean) => (input: Buffer, preset: Parameters<typeof storeCatalogImage>[2]) =>
      storeCatalogImage(db, input, preset, ORIGIN, { write });

    const dryRun = await migrateInlineImages(db, store(false), { apply: false });
    assert.equal(dryRun.inlineImages, 7);
    assert.equal(dryRun.converted, 6);
    assert.equal(dryRun.rowsUpdated, 0);
    assert.ok(dryRun.storedBytes < dryRun.inlineBytes);
    assert.deepEqual(dryRun.failures.map(({ table, id, field }) => [table, id, field]), [["products", 4, "image"]]);
    assert.equal((await db.query('SELECT count(*)::int AS count FROM "media_files"'))[0].count, 0);
    assert.equal((await db.query("SELECT image FROM categories WHERE id = 1"))[0].image, cover);

    const applied = await migrateInlineImages(db, store(true), { apply: true });
    assert.equal(applied.rowsUpdated, 5);
    assert.equal(applied.failures.length, 1);
    const categories = await db.query("SELECT image FROM categories ORDER BY id");
    assert.match(categories[0].image, MEDIA_URL);
    assert.deepEqual(categories.slice(1).map((row) => row.image), [link, ""]);
    const [promotion] = await db.query("SELECT image FROM promotions");
    assert.match(promotion.image, MEDIA_URL);
    assert.notEqual(promotion.image, categories[0].image, "promotion banners keep a larger size than category covers");
    const products = await db.query(`SELECT image, "modifierGroups" FROM products ORDER BY id`);
    assert.match(products[0].image, MEDIA_URL);
    assert.equal(products[2].image, products[0].image, "identical photos share one file");
    assert.match(products[0].modifierGroups[0].items[0].image, MEDIA_URL);
    assert.equal(products[0].modifierGroups[0].items[1].image, "");
    assert.equal(products[0].modifierGroups[0].title, "Соус");
    assert.equal(products[1].image, link);
    assert.ok(products[3].image.startsWith("data:"), "a broken picture is left for manual review");
    const [kit] = await db.query(`SELECT "freeKitItems" FROM regions WHERE id = 1`);
    assert.match(kit.freeKitItems[0].image, MEDIA_URL);
    assert.equal(kit.freeKitItems[0].image, products[0].modifierGroups[0].items[0].image);
    assert.deepEqual(kit.freeKitItems[1], { id: "ginger", name: "Имбирь", image: link, defaultQuantity: 1 });
    assert.equal((await db.query('SELECT count(*)::int AS count FROM "media_files"'))[0].count, 4);

    const again = await migrateInlineImages(db, store(true), { apply: true });
    assert.equal(again.converted, 0);
    assert.equal(again.rowsUpdated, 0);
    assert.equal((await db.query('SELECT count(*)::int AS count FROM "media_files"'))[0].count, 4);
  } finally {
    await pg.close();
  }
});

test("inline image migration skips rows edited while it runs", async () => {
  const { pg, db } = await database();
  try {
    await db.query(`CREATE TABLE categories (id serial PRIMARY KEY, image text NOT NULL DEFAULT '')`);
    await db.query(`CREATE TABLE promotions (id serial PRIMARY KEY, image text NOT NULL)`);
    await db.query(`CREATE TABLE products (id serial PRIMARY KEY, image text NOT NULL, "modifierGroups" jsonb NOT NULL DEFAULT '[]'::jsonb)`);
    await db.query(`CREATE TABLE regions (id serial PRIMARY KEY, "freeKitItems" jsonb)`);
    await db.query(`INSERT INTO categories (image) VALUES ($1)`, [await dataUrl(100, 100)]);
    const report = await migrateInlineImages(db, async (input, preset) => {
      await db.query(`UPDATE categories SET image = 'https://cdn.example.test/admin-choice.jpg' WHERE id = 1`);
      return storeCatalogImage(db, input, preset, ORIGIN);
    }, { apply: true });
    assert.equal(report.rowsUpdated, 0);
    assert.equal(report.rowsChangedDuringRun, 1);
    assert.equal((await db.query("SELECT image FROM categories"))[0].image, "https://cdn.example.test/admin-choice.jpg");
  } finally {
    await pg.close();
  }
});
