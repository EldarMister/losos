import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import {
  type CatalogImagePreset,
  decodeInlineImage,
  encodeCatalogImage,
  isInlineImage,
  MEDIA_KEY_PATTERN,
  mediaPublicOrigin,
  mediaUrl,
} from "./catalog-image";

type Queryable = Pick<DataSource, "query">;

export type StoredMedia = { contentType: string; data: Buffer };

const CACHE_LIMIT_BYTES = 64 * 1024 * 1024;

// Small in-process LRU so hot catalog images are not re-read from PostgreSQL
// on every request. Browsers cache the immutable URLs for a year anyway.
class MediaCache {
  private readonly entries = new Map<string, StoredMedia>();
  private bytes = 0;

  constructor(private readonly limit: number) {}

  get(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry;
  }

  set(key: string, entry: StoredMedia) {
    if (entry.data.length > this.limit) return;
    const previous = this.entries.get(key);
    if (previous) {
      this.bytes -= previous.data.length;
      this.entries.delete(key);
    }
    this.entries.set(key, entry);
    this.bytes += entry.data.length;
    for (const [oldestKey, oldest] of this.entries) {
      if (this.bytes <= this.limit) break;
      this.entries.delete(oldestKey);
      this.bytes -= oldest.data.length;
    }
  }
}

@Injectable()
export class MediaService {
  private readonly cache = new MediaCache(CACHE_LIMIT_BYTES);

  constructor(private readonly db: DataSource) {}

  // Converts an uploaded image to a card-sized WEBP, stores it once per content
  // hash and returns its public https URL.
  async storeImage(input: Buffer, preset: CatalogImagePreset, origin = mediaPublicOrigin()) {
    return (await storeCatalogImage(this.db, input, preset, origin)).url;
  }

  // Values that are already links (https or site-relative paths) are kept.
  async storeInlineImage(value: string, preset: CatalogImagePreset) {
    if (!isInlineImage(value)) return value;
    return this.storeImage(decodeInlineImage(value), preset);
  }

  async read(key: string): Promise<StoredMedia | null> {
    if (!MEDIA_KEY_PATTERN.test(key)) return null;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const [row] = await this.db.query(
      'SELECT "contentType", "data" FROM "media_files" WHERE "key" = $1',
      [key],
    ) as Array<{ contentType: string; data: Buffer | Uint8Array }>;
    if (!row) return null;
    const entry = { contentType: row.contentType, data: Buffer.from(row.data) };
    this.cache.set(key, entry);
    return entry;
  }
}

// With write=false the image is only converted, which lets a dry run check
// every stored picture without changing the database.
export async function storeCatalogImage(
  db: Queryable,
  input: Buffer,
  preset: CatalogImagePreset,
  origin: string,
  { write = true }: { write?: boolean } = {},
) {
  const image = await encodeCatalogImage(input, preset);
  if (write) {
    await db.query(
      `INSERT INTO "media_files" ("key", "contentType", "data", "byteSize", "width", "height")
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT ("key") DO NOTHING`,
      [image.key, image.contentType, image.data, image.data.length, image.width, image.height],
    );
  }
  return { url: mediaUrl(origin, image.key), byteSize: image.data.length };
}
