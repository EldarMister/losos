import { createHash } from "node:crypto";
import sharp from "sharp";

export type CatalogImagePreset = "product" | "category" | "promotion" | "thumbnail";

// Longest side in pixels. Product cards are ~170 px tall and the dish sheet is
// at most ~400 px wide, so 800 px stays sharp on 2x screens. Promotions open
// as full-screen stories and keep more detail.
export const CATALOG_IMAGE_PRESETS: Record<CatalogImagePreset, { maxSize: number; quality: number }> = {
  product: { maxSize: 800, quality: 80 },
  category: { maxSize: 1200, quality: 80 },
  promotion: { maxSize: 1600, quality: 80 },
  thumbnail: { maxSize: 400, quality: 80 },
};

export const MEDIA_CONTENT_TYPE = "image/webp";
export const MEDIA_KEY_PATTERN = /^[a-f0-9]{32}$/;

const INLINE_IMAGE_PREFIX = /^data:image\/[a-z0-9.+-]+(?:;[a-z0-9.+=-]+)*;base64,/i;
const BASE64_PAYLOAD = /^[A-Za-z0-9+/]+={0,2}$/;
const MAX_INPUT_BYTES = 12 * 1024 * 1024;
const MAX_INPUT_PIXELS = 50_000_000;
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp", "gif", "avif", "heif", "tiff"]);

export class InvalidImageError extends Error {}

export type EncodedImage = {
  key: string;
  contentType: typeof MEDIA_CONTENT_TYPE;
  data: Buffer;
  width: number;
  height: number;
};

export function isInlineImage(value: unknown): value is string {
  return typeof value === "string" && INLINE_IMAGE_PREFIX.test(value.trimStart());
}

export function decodeInlineImage(value: string): Buffer {
  const trimmed = value.trim();
  const prefix = INLINE_IMAGE_PREFIX.exec(trimmed);
  if (!prefix) throw new InvalidImageError("Изображение должно быть файлом JPG, PNG или WEBP");
  const payload = trimmed.slice(prefix[0].length).replace(/\s+/g, "");
  if (!payload || !BASE64_PAYLOAD.test(payload)) {
    throw new InvalidImageError("Файл изображения повреждён");
  }
  return Buffer.from(payload, "base64");
}

export function mediaKeyFor(data: Buffer) {
  return createHash("sha256").update(data).digest("hex").slice(0, 32);
}

export async function encodeCatalogImage(input: Buffer, preset: CatalogImagePreset): Promise<EncodedImage> {
  if (input.length === 0) throw new InvalidImageError("Файл изображения пустой");
  if (input.length > MAX_INPUT_BYTES) throw new InvalidImageError("Изображение больше 12 МБ");
  const { maxSize, quality } = CATALOG_IMAGE_PRESETS[preset];
  try {
    const source = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS });
    const metadata = await source.metadata();
    if (!metadata.format || !ACCEPTED_FORMATS.has(metadata.format)) {
      throw new InvalidImageError("Поддерживаются изображения JPG, PNG и WEBP");
    }
    const { data, info } = await source
      .rotate()
      .resize({ width: maxSize, height: maxSize, fit: "inside", withoutEnlargement: true })
      .webp({ quality, smartSubsample: true })
      .toBuffer({ resolveWithObject: true });
    return {
      key: mediaKeyFor(data),
      contentType: MEDIA_CONTENT_TYPE,
      data,
      width: info.width,
      height: info.height,
    };
  } catch (error) {
    if (error instanceof InvalidImageError) throw error;
    throw new InvalidImageError("Не удалось обработать изображение");
  }
}

// Absolute origin that clients use to download stored images. The mobile app
// resolves relative paths against the website, so stored URLs must be absolute.
export function mediaPublicOrigin(env: NodeJS.ProcessEnv = process.env) {
  const configured = env.MEDIA_PUBLIC_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "").replace(/\/api$/i, "");
  const railwayDomain = env.RAILWAY_PUBLIC_DOMAIN?.trim();
  if (railwayDomain) return `https://${railwayDomain}`;
  const vercelDomain = env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || env.VERCEL_URL?.trim();
  if (vercelDomain) return `https://${vercelDomain}`;
  if (env.NODE_ENV === "production") {
    throw new Error("Set MEDIA_PUBLIC_BASE_URL to the public API origin to store images");
  }
  return `http://localhost:${env.PORT || 4000}`;
}

export function mediaUrl(origin: string, key: string) {
  return `${origin.replace(/\/+$/, "")}/api/media/${key}.webp`;
}
