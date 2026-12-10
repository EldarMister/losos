import type { MigrationInterface, QueryRunner } from "typeorm";

export class AddReferralProgram1785015000000 implements MigrationInterface {
  name = "AddReferralProgram1785015000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "phone_accounts" ADD COLUMN IF NOT EXISTS "referralCode" varchar(16)`);
    await queryRunner.query(`ALTER TABLE "phone_accounts" ADD COLUMN IF NOT EXISTS "referredByPhone" varchar(20)`);
    await queryRunner.query(`ALTER TABLE "phone_accounts" ADD COLUMN IF NOT EXISTS "referredAt" timestamptz`);
    await queryRunner.query(`ALTER TABLE "phone_accounts" ADD COLUMN IF NOT EXISTS "bonusBalance" integer NOT NULL DEFAULT 0`);
    await queryRunner.query(`
      ALTER TABLE "phone_accounts"
        ADD CONSTRAINT "CHK_phone_accounts_bonus_balance" CHECK ("bonusBalance" >= 0),
        ADD CONSTRAINT "CHK_phone_accounts_not_self_referred" CHECK ("referredByPhone" IS NULL OR "referredByPhone" <> "phone"),
        ADD CONSTRAINT "FK_phone_accounts_referred_by" FOREIGN KEY ("referredByPhone")
          REFERENCES "phone_accounts"("phone") ON DELETE SET NULL
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_phone_accounts_referral_code" ON "phone_accounts" ("referralCode") WHERE "referralCode" IS NOT NULL`);
    await queryRunner.query(`CREATE INDEX "IDX_phone_accounts_referred_by" ON "phone_accounts" ("referredByPhone") WHERE "referredByPhone" IS NOT NULL`);

    await queryRunner.query(`ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "bonusPaid" integer NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE "orders" ADD CONSTRAINT "CHK_orders_bonus_paid" CHECK ("bonusPaid" >= 0 AND "bonusPaid" <= "subtotal")`);

    await queryRunner.query(`
      CREATE TABLE "referral_settings" (
        "id" smallint PRIMARY KEY DEFAULT 1 CHECK ("id" = 1),
        "enabled" boolean NOT NULL DEFAULT true,
        "referrerBonus" integer NOT NULL DEFAULT 20 CHECK ("referrerBonus" BETWEEN 0 AND 1000000),
        "inviteeBonus" integer NOT NULL DEFAULT 0 CHECK ("inviteeBonus" BETWEEN 0 AND 1000000),
        "minOrderAmount" integer NOT NULL DEFAULT 500 CHECK ("minOrderAmount" BETWEEN 0 AND 10000000),
        "maxBonusPaymentPercent" integer NOT NULL DEFAULT 50 CHECK ("maxBonusPaymentPercent" BETWEEN 0 AND 100),
        "updatedBy" varchar(160) NOT NULL DEFAULT '',
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`INSERT INTO "referral_settings" ("id") VALUES (1) ON CONFLICT DO NOTHING`);

    // Every balance change is an append-only ledger row. Partial unique indexes
    // make rewards, order payments and refunds idempotent under retries.
    await queryRunner.query(`
      CREATE TABLE "bonus_transactions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "phone" varchar(20) NOT NULL CONSTRAINT "FK_bonus_transactions_phone" REFERENCES "phone_accounts"("phone") ON DELETE CASCADE,
        "type" varchar(30) NOT NULL CONSTRAINT "CHK_bonus_transactions_type"
          CHECK ("type" IN ('referral_reward', 'welcome_bonus', 'order_payment', 'order_refund', 'admin_adjustment')),
        "delta" integer NOT NULL CONSTRAINT "CHK_bonus_transactions_delta" CHECK ("delta" <> 0),
        "balanceAfter" integer NOT NULL CONSTRAINT "CHK_bonus_transactions_balance" CHECK ("balanceAfter" >= 0),
        "orderId" uuid CONSTRAINT "FK_bonus_transactions_order" REFERENCES "orders"("id") ON DELETE SET NULL,
        "relatedPhone" varchar(80),
        "description" varchar(240) NOT NULL DEFAULT '',
        "actorName" varchar(160),
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_bonus_transactions_phone_created" ON "bonus_transactions" ("phone", "createdAt" DESC)`);
    await queryRunner.query(`CREATE INDEX "IDX_bonus_transactions_order" ON "bonus_transactions" ("orderId") WHERE "orderId" IS NOT NULL`);
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_bonus_transactions_referral_invitee" ON "bonus_transactions" ("relatedPhone") WHERE "type" = 'referral_reward'`);
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_bonus_transactions_welcome" ON "bonus_transactions" ("phone") WHERE "type" = 'welcome_bonus'`);
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_bonus_transactions_order_payment" ON "bonus_transactions" ("orderId") WHERE "type" = 'order_payment'`);
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_bonus_transactions_order_refund" ON "bonus_transactions" ("orderId") WHERE "type" = 'order_refund'`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "bonus_transactions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "referral_settings"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "CHK_orders_bonus_paid"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN IF EXISTS "bonusPaid"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_phone_accounts_referred_by"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_phone_accounts_referral_code"`);
    await queryRunner.query(`ALTER TABLE "phone_accounts" DROP CONSTRAINT IF EXISTS "FK_phone_accounts_referred_by"`);
    await queryRunner.query(`ALTER TABLE "phone_accounts" DROP CONSTRAINT IF EXISTS "CHK_phone_accounts_not_self_referred"`);
    await queryRunner.query(`ALTER TABLE "phone_accounts" DROP CONSTRAINT IF EXISTS "CHK_phone_accounts_bonus_balance"`);
    await queryRunner.query(`ALTER TABLE "phone_accounts" DROP COLUMN IF EXISTS "bonusBalance"`);
    await queryRunner.query(`ALTER TABLE "phone_accounts" DROP COLUMN IF EXISTS "referredAt"`);
    await queryRunner.query(`ALTER TABLE "phone_accounts" DROP COLUMN IF EXISTS "referredByPhone"`);
    await queryRunner.query(`ALTER TABLE "phone_accounts" DROP COLUMN IF EXISTS "referralCode"`);
  }
}
