import "reflect-metadata";
import dataSource from "./data-source";
import { mediaPublicOrigin } from "./media/catalog-image";
import { migrateInlineImages } from "./media/inline-image-migration";
import { storeCatalogImage } from "./media/media.service";

// Moves catalog photos stored as data: URLs into media files.
//   node dist/migrate-inline-images.js            dry run: converts in memory, changes nothing
//   node dist/migrate-inline-images.js --apply    stores files and rewrites image fields
// Options: --base-url=https://api.example.com (public API origin for image URLs;
// defaults to MEDIA_PUBLIC_BASE_URL or RAILWAY_PUBLIC_DOMAIN).

const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} МБ`;

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const baseUrl = args.find((arg) => arg.startsWith("--base-url="))?.slice("--base-url=".length);
  const origin = mediaPublicOrigin(baseUrl ? { ...process.env, MEDIA_PUBLIC_BASE_URL: baseUrl } : process.env);
  const databaseHost = (() => {
    const url = (dataSource.options as { url?: string }).url ?? "";
    try { return new URL(url).hostname; } catch { return "unknown"; }
  })();
  const localDatabase = ["localhost", "127.0.0.1", "::1"].includes(databaseHost);
  if (apply && !localDatabase && !origin.startsWith("https://")) {
    throw new Error(`Image URLs must use https for a shared database, got ${origin}. Pass --base-url=https://…`);
  }

  console.log(`${apply ? "Перенос" : "Проверка (без изменений)"}: база ${databaseHost}, ссылки ${origin}/api/media/…`);
  await dataSource.initialize();
  try {
    const [table] = await dataSource.query(`SELECT to_regclass('media_files') AS name`);
    if (apply && !table?.name) {
      throw new Error("Table media_files is missing. Run `npm --prefix server run migration:run` first.");
    }
    const report = await migrateInlineImages(
      dataSource,
      (input, preset) => storeCatalogImage(dataSource, input, preset, origin, { write: apply }),
      { apply, log: (message) => console.log(message) },
    );
    console.log(`Найдено встроенных изображений: ${report.inlineImages} (${megabytes(report.inlineBytes)} в базе)`);
    console.log(`Сконвертировано: ${report.converted} → ${megabytes(report.storedBytes)} в WEBP`);
    if (apply) {
      console.log(`Обновлено строк: ${report.rowsUpdated}`);
      if (report.rowsChangedDuringRun) {
        console.log(`Изменились во время переноса (запустите ещё раз): ${report.rowsChangedDuringRun}`);
      }
    } else {
      console.log("Ничего не изменено. Для переноса запустите с флагом --apply.");
    }
    for (const failure of report.failures) {
      console.log(`Не удалось: ${failure.table} #${failure.id} ${failure.field} — ${failure.reason}`);
    }
    if (report.failures.length) process.exitCode = 1;
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
