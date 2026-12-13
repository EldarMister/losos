import { createHash } from "node:crypto";
import { type CatalogImagePreset, decodeInlineImage, isInlineImage } from "./catalog-image";

type Queryable = { query(sql: string, params?: unknown[]): Promise<any[]> };
type JsonImageItem = { image?: unknown };
type JsonImageGroup = { items?: JsonImageItem[] };

export type StoredImage = { url: string; byteSize: number };
export type ImageStore = (input: Buffer, preset: CatalogImagePreset) => Promise<StoredImage>;

export type InlineImageFailure = { table: string; id: number; field: string; reason: string };

export type InlineImageMigrationReport = {
  apply: boolean;
  inlineImages: number;
  converted: number;
  inlineBytes: number;
  storedBytes: number;
  rowsUpdated: number;
  rowsChangedDuringRun: number;
  failures: InlineImageFailure[];
};

const inlineColumn = (column: string) => `ltrim(${column}) ILIKE 'data:image/%'`;
const inlineJson = (column: string) => `${column}::text LIKE '%"data:image/%'`;
// TypeORM returns [rows, count] for a bare UPDATE, so updates are wrapped in a
// CTE to always get the updated rows back.
const guardedUpdate = (update: string) => `WITH updated AS (${update} RETURNING id) SELECT id FROM updated`;

// Moves catalog pictures stored as data: URLs into media files and replaces
// them with https URLs. Only data: values are touched, so the run can be
// repeated safely: a second run finds nothing to convert. A row edited in the
// admin panel while the run is in progress is left for the next run.
export async function migrateInlineImages(
  db: Queryable,
  store: ImageStore,
  { apply, log = () => undefined }: { apply: boolean; log?: (message: string) => void },
): Promise<InlineImageMigrationReport> {
  const report: InlineImageMigrationReport = {
    apply,
    inlineImages: 0,
    converted: 0,
    inlineBytes: 0,
    storedBytes: 0,
    rowsUpdated: 0,
    rowsChangedDuringRun: 0,
    failures: [],
  };
  const converted = new Map<string, Promise<StoredImage>>();

  const convert = async (value: unknown, preset: CatalogImagePreset, table: string, id: number, field: string) => {
    if (!isInlineImage(value)) return value;
    report.inlineImages += 1;
    report.inlineBytes += value.length;
    const cacheKey = `${preset}:${createHash("sha256").update(value).digest("hex")}`;
    let pending = converted.get(cacheKey);
    if (!pending) {
      pending = Promise.resolve().then(() => store(decodeInlineImage(value), preset));
      converted.set(cacheKey, pending);
    }
    try {
      const stored = await pending;
      report.converted += 1;
      report.storedBytes += stored.byteSize;
      return stored.url;
    } catch (error) {
      report.failures.push({ table, id, field, reason: error instanceof Error ? error.message : String(error) });
      return value;
    }
  };

  const convertItems = async <T extends JsonImageItem>(items: T[], table: string, id: number, field: string) => {
    let changed = false;
    const next: T[] = [];
    for (const [index, item] of items.entries()) {
      const image = await convert(item?.image, "thumbnail", table, id, `${field}[${index}].image`);
      if (image !== item?.image) {
        changed = true;
        next.push({ ...item, image });
      } else {
        next.push(item);
      }
    }
    return { changed, items: next };
  };

  const recordUpdate = (table: string, id: number, rows: unknown[]) => {
    if (rows.length) {
      report.rowsUpdated += 1;
      log(`${table} #${id}: изображения перенесены`);
    } else {
      report.rowsChangedDuringRun += 1;
      log(`${table} #${id}: строка изменилась во время переноса, пропущена`);
    }
  };

  for (const [table, preset] of [["categories", "category"], ["promotions", "promotion"]] as const) {
    const ids = await db.query(`SELECT id FROM "${table}" WHERE ${inlineColumn('"image"')} ORDER BY id`);
    for (const { id } of ids) {
      const [row] = await db.query(`SELECT "image", md5("image") AS "imageHash" FROM "${table}" WHERE id = $1`, [id]);
      if (!row) continue;
      const image = await convert(row.image, preset, table, id, "image");
      if (image === row.image || !apply) continue;
      recordUpdate(table, id, await db.query(
        guardedUpdate(`UPDATE "${table}" SET "image" = $2 WHERE id = $1 AND md5("image") = $3`),
        [id, image, row.imageHash],
      ));
    }
  }

  const productIds = await db.query(
    `SELECT id FROM "products" WHERE ${inlineColumn('"image"')} OR ${inlineJson('"modifierGroups"')} ORDER BY id`,
  );
  for (const { id } of productIds) {
    const [row] = await db.query(
      `SELECT "image", "modifierGroups", md5("image") AS "imageHash", md5("modifierGroups"::text) AS "groupsHash"
       FROM "products" WHERE id = $1`,
      [id],
    );
    if (!row) continue;
    const image = await convert(row.image, "product", "products", id, "image");
    let groupsChanged = false;
    const groups: JsonImageGroup[] = [];
    for (const [index, group] of ((row.modifierGroups ?? []) as JsonImageGroup[]).entries()) {
      if (!Array.isArray(group?.items)) {
        groups.push(group);
        continue;
      }
      const result = await convertItems(group.items, "products", id, `modifierGroups[${index}].items`);
      groupsChanged ||= result.changed;
      groups.push(result.changed ? { ...group, items: result.items } : group);
    }
    if ((image === row.image && !groupsChanged) || !apply) continue;
    recordUpdate("products", id, await db.query(
      guardedUpdate(`UPDATE "products" SET "image" = $2, "modifierGroups" = $3::jsonb
       WHERE id = $1 AND md5("image") = $4 AND md5("modifierGroups"::text) = $5`),
      [id, image, JSON.stringify(groups), row.imageHash, row.groupsHash],
    ));
  }

  const regionIds = await db.query(`SELECT id FROM "regions" WHERE ${inlineJson('"freeKitItems"')} ORDER BY id`);
  for (const { id } of regionIds) {
    const [row] = await db.query(
      `SELECT "freeKitItems", md5("freeKitItems"::text) AS "itemsHash" FROM "regions" WHERE id = $1`,
      [id],
    );
    if (!row || !Array.isArray(row.freeKitItems)) continue;
    const result = await convertItems(row.freeKitItems as JsonImageItem[], "regions", id, "freeKitItems");
    if (!result.changed || !apply) continue;
    recordUpdate("regions", id, await db.query(
      guardedUpdate(`UPDATE "regions" SET "freeKitItems" = $2::jsonb WHERE id = $1 AND md5("freeKitItems"::text) = $3`),
      [id, JSON.stringify(result.items), row.itemsHash],
    ));
  }

  return report;
}
