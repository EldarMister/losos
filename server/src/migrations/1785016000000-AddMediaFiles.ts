import { MigrationInterface, QueryRunner } from "typeorm";

// Catalog images uploaded in the admin panel. Rows are keyed by a hash of the
// stored WEBP, so the same picture is kept once and its URL never changes.
export class AddMediaFiles1785016000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE IF NOT EXISTS "media_files" (
      "key" varchar(64) PRIMARY KEY,
      "contentType" varchar(64) NOT NULL,
      "data" bytea NOT NULL,
      "byteSize" integer NOT NULL,
      "width" integer NOT NULL,
      "height" integer NOT NULL,
      "createdAt" timestamp with time zone NOT NULL DEFAULT now()
    )`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE "media_files"');
  }
}
