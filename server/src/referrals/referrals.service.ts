import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, type EntityManager } from "typeorm";
import { PhoneAuthService } from "../auth/phone-auth.service";
import type { StaffIdentity } from "../admin/admin-permissions";
import {
  applyBonusDelta,
  generateReferralCode,
  hasEarnedReferralReward,
  maskPhone,
  normalizeReferralCode,
  readReferralSettings,
  type ReferralSettings,
} from "./bonus-ledger";
import { CUSTOMER_PHONE_PATTERN, type UpdateReferralSettingsDto } from "./referrals.dto";

type Queryable = Pick<EntityManager, "query">;
type InviteeStatus = "registered" | "pending" | "ordered" | "rewarded";

const publicProgram = (settings: ReferralSettings) => ({
  enabled: settings.enabled,
  referrerBonus: settings.referrerBonus,
  inviteeBonus: settings.inviteeBonus,
  minOrderAmount: settings.minOrderAmount,
  maxBonusPaymentPercent: settings.maxBonusPaymentPercent,
});

const adminSettings = (settings: ReferralSettings) => ({
  ...publicProgram(settings),
  updatedBy: settings.updatedBy,
  updatedAt: settings.updatedAt,
});

function inviteeStatus(row: { completedOrders: number; activeOrders: number; reward: number | null }): InviteeStatus {
  if (Number(row.reward) > 0) return "rewarded";
  if (Number(row.completedOrders) > 0) return "ordered";
  if (Number(row.activeOrders) > 0) return "pending";
  return "registered";
}

function isUniqueViolation(error: unknown) {
  const candidate = error as { code?: string; driverError?: { code?: string } } | null;
  return candidate?.code === "23505" || candidate?.driverError?.code === "23505";
}

function assertCustomerPhone(phone: string) {
  if (!CUSTOMER_PHONE_PATTERN.test(phone)) throw new BadRequestException("Некорректный номер телефона");
}

const CUSTOMER_NAME_SQL = (alias: string) => `COALESCE(
  NULLIF((SELECT profile."name" FROM "admin_customer_profiles" profile WHERE profile."phone" = ${alias}."phone"), ''),
  (SELECT latest."customerName" FROM "orders" latest WHERE latest."phone" = ${alias}."phone" ORDER BY latest."createdAt" DESC LIMIT 1),
  ''
)`;

@Injectable()
export class ReferralsService {
  constructor(
    private readonly db: DataSource,
    private readonly auth: PhoneAuthService,
  ) {}

  async program() {
    return publicProgram(await readReferralSettings(this.db));
  }

  async me(phone: string, verificationToken: string) {
    await this.auth.assertAccount(phone, verificationToken);
    const code = await this.ensureCode(phone);
    const settings = await readReferralSettings(this.db);
    const [account] = await this.db.query(`
      SELECT account."bonusBalance", account."referredByPhone", referrer."referralCode" AS "referrerCode",
        EXISTS (SELECT 1 FROM "orders" o WHERE o."phone" = account."phone" AND o."status" = 'completed') AS "hasCompletedOrders"
      FROM "phone_accounts" account
      LEFT JOIN "phone_accounts" referrer ON referrer."phone" = account."referredByPhone"
      WHERE account."phone" = $1
    `, [phone]) as Array<{ bonusBalance: number; referredByPhone: string | null; referrerCode: string | null; hasCompletedOrders: boolean }>;
    const invitees = await this.invitees(this.db, phone, 100);
    const stats = await this.referrerStats(this.db, phone);
    const history = await this.history(this.db, phone, 50);
    const balance = Number(account?.bonusBalance ?? 0);
    return {
      code,
      balance,
      program: publicProgram(settings),
      stats,
      referredBy: account?.referredByPhone ? { code: account.referrerCode || "" } : null,
      canApplyCode: settings.enabled && !account?.referredByPhone && !account?.hasCompletedOrders,
      invitees: invitees.map((invitee) => ({
        phone: maskPhone(invitee.phone),
        joinedAt: invitee.referredAt,
        status: invitee.status,
        reward: invitee.reward,
      })),
      history: history.map(({ relatedPhone: _relatedPhone, actorName: _actorName, ...entry }) => entry),
    };
  }

  async apply(phone: string, verificationToken: string, rawCode: string) {
    await this.auth.assertAccount(phone, verificationToken);
    const code = normalizeReferralCode(rawCode);
    if (code.length < 4) throw new BadRequestException("Введите промокод друга");
    const settings = await readReferralSettings(this.db);
    if (!settings.enabled) throw new ConflictException("Реферальная программа сейчас не действует");
    await this.db.transaction(async (manager) => {
      const [me] = await manager.query(
        `SELECT "phone", "referredByPhone", "referralCode" FROM "phone_accounts" WHERE "phone" = $1 FOR UPDATE`,
        [phone],
      ) as Array<{ phone: string; referredByPhone: string | null; referralCode: string | null }>;
      if (!me) throw new NotFoundException("Войдите в профиль ещё раз");
      if (me.referredByPhone) throw new ConflictException("Вы уже применили промокод друга");
      if (me.referralCode === code) throw new BadRequestException("Нельзя применить собственный промокод");
      const [referrer] = await manager.query(
        `SELECT "phone", "referredByPhone" FROM "phone_accounts" WHERE "referralCode" = $1`,
        [code],
      ) as Array<{ phone: string; referredByPhone: string | null }>;
      if (!referrer) throw new NotFoundException("Промокод не найден. Проверьте написание");
      if (referrer.phone === phone) throw new BadRequestException("Нельзя применить собственный промокод");
      if (referrer.referredByPhone === phone) throw new BadRequestException("Нельзя применить промокод друга, которого пригласили вы");
      const [completed] = await manager.query(
        `SELECT 1 FROM "orders" WHERE "phone" = $1 AND "status" = 'completed' LIMIT 1`,
        [phone],
      );
      if (completed) throw new ConflictException("Промокод друга действует только до первого выполненного заказа");
      if (await hasEarnedReferralReward(manager, phone)) {
        throw new ConflictException("Этот номер уже участвовал в программе приглашений");
      }
      await manager.query(
        `UPDATE "phone_accounts" SET "referredByPhone" = $2, "referredAt" = now() WHERE "phone" = $1`,
        [phone, referrer.phone],
      );
    });
    return this.me(phone, verificationToken);
  }

  // Administration -----------------------------------------------------------

  async settings() {
    return adminSettings(await readReferralSettings(this.db));
  }

  async updateSettings(dto: UpdateReferralSettingsDto, staff: StaffIdentity) {
    const fields = (["enabled", "referrerBonus", "inviteeBonus", "minOrderAmount", "maxBonusPaymentPercent"] as const)
      .filter((key) => dto[key] !== undefined);
    if (!fields.length) throw new BadRequestException("Нет изменений для сохранения");
    await this.db.query(`INSERT INTO "referral_settings" ("id") VALUES (1) ON CONFLICT DO NOTHING`);
    const assignments = fields.map((field, index) => `"${field}" = $${index + 1}`);
    await this.db.query(
      `UPDATE "referral_settings" SET ${assignments.join(", ")}, "updatedBy" = $${fields.length + 1}, "updatedAt" = now() WHERE "id" = 1`,
      [...fields.map((field) => dto[field]), staff.name.slice(0, 160)],
    );
    return this.settings();
  }

  async list(search: string, limit: number, offset: number) {
    const pattern = `%${search.trim()}%`;
    const code = normalizeReferralCode(search);
    const filter = `(
      ($1 = '%%' AND (COALESCE(ref."invited", 0) > 0 OR account."bonusBalance" > 0 OR EXISTS (SELECT 1 FROM "bonus_transactions" t WHERE t."phone" = account."phone")))
      OR ($1 <> '%%' AND (account."phone" ILIKE $1 OR ($2 <> '' AND account."referralCode" = $2) OR ${CUSTOMER_NAME_SQL("account")} ILIKE $1))
    )`;
    const referrers = `
      SELECT invited."referredByPhone" AS "phone",
        COUNT(*)::int AS "invited",
        COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "orders" o WHERE o."phone" = invited."phone" AND o."status" = 'completed'))::int AS "ordered",
        MAX(invited."referredAt") AS "lastInvitedAt"
      FROM "phone_accounts" invited
      WHERE invited."referredByPhone" IS NOT NULL
      GROUP BY invited."referredByPhone"
    `;
    const rows = await this.db.query(`
      WITH ref AS (${referrers})
      SELECT account."phone", account."referralCode" AS "code", account."bonusBalance" AS "balance",
        COALESCE(ref."invited", 0) AS "invited", COALESCE(ref."ordered", 0) AS "ordered", ref."lastInvitedAt",
        COALESCE((SELECT SUM(t."delta") FROM "bonus_transactions" t WHERE t."phone" = account."phone" AND t."type" = 'referral_reward'), 0)::int AS "earned",
        ${CUSTOMER_NAME_SQL("account")} AS "name"
      FROM "phone_accounts" account
      LEFT JOIN ref ON ref."phone" = account."phone"
      WHERE ${filter}
      ORDER BY COALESCE(ref."invited", 0) DESC, ref."lastInvitedAt" DESC NULLS LAST, account."phone" ASC
      LIMIT $3 OFFSET $4
    `, [pattern, code, limit, offset]) as Array<Record<string, unknown>>;
    const [{ total = 0 } = {}] = await this.db.query(`
      WITH ref AS (${referrers})
      SELECT COUNT(*)::int AS "total"
      FROM "phone_accounts" account
      LEFT JOIN ref ON ref."phone" = account."phone"
      WHERE ${filter}
    `, [pattern, code]) as Array<{ total?: number }>;
    const [summary] = await this.db.query(`
      SELECT
        (SELECT COUNT(DISTINCT "referredByPhone") FROM "phone_accounts" WHERE "referredByPhone" IS NOT NULL)::int AS "referrers",
        (SELECT COUNT(*) FROM "phone_accounts" WHERE "referredByPhone" IS NOT NULL)::int AS "invited",
        (SELECT COUNT(*) FROM "phone_accounts" invited WHERE invited."referredByPhone" IS NOT NULL
          AND EXISTS (SELECT 1 FROM "orders" o WHERE o."phone" = invited."phone" AND o."status" = 'completed'))::int AS "ordered",
        COALESCE((SELECT SUM("delta") FROM "bonus_transactions" WHERE "type" IN ('referral_reward', 'welcome_bonus')), 0)::int AS "issued",
        COALESCE((SELECT -SUM("delta") FROM "bonus_transactions" WHERE "type" IN ('order_payment', 'order_refund')), 0)::int AS "spent",
        COALESCE((SELECT SUM("bonusBalance") FROM "phone_accounts"), 0)::int AS "outstanding"
    `) as Array<Record<string, number>>;
    return {
      summary,
      items: rows.map((row) => ({
        phone: String(row.phone),
        name: String(row.name || ""),
        code: row.code ? String(row.code) : null,
        balance: Number(row.balance),
        invited: Number(row.invited),
        ordered: Number(row.ordered),
        earned: Number(row.earned),
        lastInvitedAt: row.lastInvitedAt ?? null,
      })),
      total: Number(total),
      limit,
      offset,
    };
  }

  async detail(phone: string) {
    assertCustomerPhone(phone);
    const [account] = await this.db.query(`
      SELECT account."phone", account."referralCode" AS "code", account."bonusBalance" AS "balance",
        account."referredByPhone", account."referredAt", ${CUSTOMER_NAME_SQL("account")} AS "name",
        referrer."referralCode" AS "referrerCode", ${CUSTOMER_NAME_SQL("referrer")} AS "referrerName"
      FROM "phone_accounts" account
      LEFT JOIN "phone_accounts" referrer ON referrer."phone" = account."referredByPhone"
      WHERE account."phone" = $1
    `, [phone]) as Array<Record<string, unknown>>;
    if (!account) throw new NotFoundException("Клиент ещё не входил в профиль");
    const invitees = await this.invitees(this.db, phone, 200);
    return {
      phone,
      name: String(account.name || ""),
      code: account.code ? String(account.code) : null,
      balance: Number(account.balance),
      referredBy: account.referredByPhone
        ? { phone: String(account.referredByPhone), name: String(account.referrerName || ""), code: account.referrerCode ? String(account.referrerCode) : null, at: account.referredAt }
        : null,
      stats: await this.referrerStats(this.db, phone),
      invitees,
      history: await this.history(this.db, phone, 100),
    };
  }

  async customerSummary(phone: string) {
    const [account] = await this.db.query(
      `SELECT "referralCode" AS "code", "bonusBalance" AS "balance", "referredByPhone" FROM "phone_accounts" WHERE "phone" = $1`,
      [phone],
    ) as Array<{ code: string | null; balance: number; referredByPhone: string | null }>;
    if (!account) return null;
    return {
      code: account.code,
      balance: Number(account.balance),
      referredByPhone: account.referredByPhone,
      ...(await this.referrerStats(this.db, phone)),
    };
  }

  async adjust(phone: string, delta: number, reason: string, staff: StaffIdentity) {
    assertCustomerPhone(phone);
    await this.db.transaction(async (manager) => {
      const applied = await applyBonusDelta(manager, {
        phone,
        type: "admin_adjustment",
        delta,
        description: reason,
        actorName: staff.name.slice(0, 160),
      });
      if (!applied) throw new NotFoundException("Клиент ещё не входил в профиль");
    });
    return this.detail(phone);
  }

  // Shared queries -------------------------------------------------------------

  private async ensureCode(phone: string) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const [existing] = await this.db.query(
        `SELECT "referralCode" FROM "phone_accounts" WHERE "phone" = $1`,
        [phone],
      ) as Array<{ referralCode: string | null }>;
      if (!existing) throw new NotFoundException("Войдите в профиль ещё раз");
      if (existing.referralCode) return existing.referralCode;
      try {
        await this.db.query(
          `UPDATE "phone_accounts" SET "referralCode" = $2 WHERE "phone" = $1 AND "referralCode" IS NULL`,
          [phone, generateReferralCode()],
        );
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
    }
    throw new ConflictException("Не удалось создать промокод. Попробуйте ещё раз");
  }

  private async referrerStats(db: Queryable, phone: string) {
    const [stats] = await db.query(`
      SELECT
        COUNT(*)::int AS "invited",
        COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "orders" o WHERE o."phone" = invited."phone" AND o."status" = 'completed'))::int AS "ordered",
        COALESCE((SELECT SUM(t."delta") FROM "bonus_transactions" t WHERE t."phone" = $1 AND t."type" = 'referral_reward'), 0)::int AS "earned",
        COALESCE((SELECT COUNT(*) FROM "bonus_transactions" t WHERE t."phone" = $1 AND t."type" = 'referral_reward'), 0)::int AS "rewarded"
      FROM "phone_accounts" invited
      WHERE invited."referredByPhone" = $1
    `, [phone]) as Array<{ invited: number; ordered: number; earned: number; rewarded: number }>;
    return {
      invited: Number(stats?.invited ?? 0),
      ordered: Number(stats?.ordered ?? 0),
      rewarded: Number(stats?.rewarded ?? 0),
      earned: Number(stats?.earned ?? 0),
    };
  }

  private async invitees(db: Queryable, phone: string, limit: number) {
    const rows = await db.query(`
      SELECT invited."phone", invited."referredAt", ${CUSTOMER_NAME_SQL("invited")} AS "name",
        COUNT(o."id") FILTER (WHERE o."status" = 'completed')::int AS "completedOrders",
        COUNT(o."id") FILTER (WHERE o."status" NOT IN ('completed', 'cancelled'))::int AS "activeOrders",
        (SELECT t."delta" FROM "bonus_transactions" t
          WHERE t."phone" = $1 AND t."type" = 'referral_reward' AND t."relatedPhone" = invited."phone" LIMIT 1) AS "reward"
      FROM "phone_accounts" invited
      LEFT JOIN "orders" o ON o."phone" = invited."phone"
      WHERE invited."referredByPhone" = $1
      GROUP BY invited."phone", invited."referredAt"
      ORDER BY invited."referredAt" DESC NULLS LAST, invited."phone" ASC
      LIMIT $2
    `, [phone, limit]) as Array<{ phone: string; referredAt: Date | null; name: string; completedOrders: number; activeOrders: number; reward: number | null }>;
    return rows.map((row) => ({
      phone: row.phone,
      name: row.name || "",
      referredAt: row.referredAt,
      completedOrders: Number(row.completedOrders),
      activeOrders: Number(row.activeOrders),
      reward: row.reward === null ? null : Number(row.reward),
      status: inviteeStatus(row),
    }));
  }

  private async history(db: Queryable, phone: string, limit: number) {
    const rows = await db.query(`
      SELECT "id", "type", "delta", "balanceAfter", "description", "orderId", "relatedPhone", "actorName", "createdAt"
      FROM "bonus_transactions"
      WHERE "phone" = $1
      ORDER BY "createdAt" DESC, "id" DESC
      LIMIT $2
    `, [phone, limit]) as Array<{ id: string; type: string; delta: number; balanceAfter: number; description: string; orderId: string | null; relatedPhone: string | null; actorName: string | null; createdAt: Date }>;
    return rows.map((row) => ({
      ...row,
      delta: Number(row.delta),
      balanceAfter: Number(row.balanceAfter),
      relatedPhone: row.relatedPhone?.startsWith("h:") ? null : row.relatedPhone,
    }));
  }
}
