"use client";
import { translateAdmin as t, adminLocale } from "./i18n/store";
import { useAdminLanguage } from "./i18n/react";

import { ArrowLeft, RefreshCw, Search } from "lucide-react";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { DialogFooter } from "./ui/dialog";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Switch } from "./ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { useAdminAccess } from "./admin-access";
import { useDraftEditor } from "./use-unsaved-changes";
import { EditorDialog, ListPagination, WorkspaceHeading, WorkspaceStats } from "./workspace-kit";
import type { AdminRequest, BonusTransaction, ReferralDetail, ReferralInviteeStatus, ReferralListItem, ReferralSettings, ReferralSummary } from "./admin-types";

type ReferralsWorkspaceProps = {
    request: AdminRequest;
    onNotice: (message: string, tone?: "success" | "error") => void;
};
type SettingsDraft = {
    enabled: boolean;
    referrerBonus: string;
    inviteeBonus: string;
    minOrderAmount: string;
    maxBonusPaymentPercent: string;
};
type AdjustDraft = { direction: "add" | "remove"; amount: string; reason: string };
const PAGE_SIZE = 25;
const inviteeStatusLabels: Record<ReferralInviteeStatus, string> = {
    get registered() {
        return t("Ещё не заказывал");
    },
    get pending() {
        return t("Заказ в работе");
    },
    get ordered() {
        return t("Заказал");
    },
    get rewarded() {
        return t("Бонус начислен");
    },
};
const transactionLabels: Record<BonusTransaction["type"], string> = {
    get referral_reward() {
        return t("Бонус за друга");
    },
    get welcome_bonus() {
        return t("Приветственный бонус");
    },
    get order_payment() {
        return t("Оплата заказа");
    },
    get order_refund() {
        return t("Возврат за отмену");
    },
    get admin_adjustment() {
        return t("Корректировка");
    },
};
function formatMoney(value: number) {
    return t("{0} сом", { "0": Math.round(value).toLocaleString(adminLocale()) });
}
function formatNumber(value: number) {
    return value.toLocaleString(adminLocale());
}
function formatSigned(value: number) {
    return `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatMoney(Math.abs(value))}`;
}
function formatDate(value: string | null | undefined) {
    if (!value)
        return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime()))
        return "—";
    return new Intl.DateTimeFormat(adminLocale(), {
        timeZone: "Asia/Bishkek",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    }).format(date);
}
function toDraft(settings: ReferralSettings): SettingsDraft {
    return {
        enabled: settings.enabled,
        referrerBonus: String(settings.referrerBonus),
        inviteeBonus: String(settings.inviteeBonus),
        minOrderAmount: String(settings.minOrderAmount),
        maxBonusPaymentPercent: String(settings.maxBonusPaymentPercent),
    };
}
function wholeNumber(value: string, max: number) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= 0 && parsed <= max ? parsed : null;
}
function statusVariant(status: ReferralInviteeStatus) {
    return status === "rewarded" ? "default" : status === "registered" ? "outline" : "secondary";
}
export function ReferralsWorkspace({ request, onNotice }: ReferralsWorkspaceProps) {
    useAdminLanguage();
    const { can } = useAdminAccess();
    const canEdit = can("referrals.edit");
    const [settings, setSettings] = useState<ReferralSettings | null>(null);
    const [draft, setDraft] = useState<SettingsDraft | null>(null);
    const [savingSettings, setSavingSettings] = useState(false);
    const [summary, setSummary] = useState<ReferralSummary | null>(null);
    const [items, setItems] = useState<ReferralListItem[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(0);
    const [searchDraft, setSearchDraft] = useState("");
    const [search, setSearch] = useState("");
    const [listLoading, setListLoading] = useState(true);
    const [error, setError] = useState("");
    const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
    const [detail, setDetail] = useState<ReferralDetail | null>(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [detailError, setDetailError] = useState("");
    const [adjustDraft, setAdjustDraft, closeAdjust] = useDraftEditor<AdjustDraft>();
    const [adjusting, setAdjusting] = useState(false);
    const listSequence = useRef(0);
    const detailSequence = useRef(0);
    const loadSettings = useCallback(async () => {
        try {
            const result = await request<ReferralSettings>("/admin/referrals/settings");
            setSettings(result);
            setDraft(toDraft(result));
        }
        catch (loadError) {
            setError(loadError instanceof Error ? loadError.message : t("Не удалось загрузить реферальную программу"));
        }
    }, [request]);
    const loadList = useCallback(async () => {
        const sequence = ++listSequence.current;
        setListLoading(true);
        setError("");
        try {
            const query = new URLSearchParams({ search, limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
            const result = await request<{
                summary: ReferralSummary;
                items: ReferralListItem[];
                total: number;
            }>(`/admin/referrals?${query}`);
            if (sequence !== listSequence.current)
                return;
            setSummary(result.summary);
            setItems(result.items);
            setTotal(result.total);
        }
        catch (loadError) {
            if (sequence !== listSequence.current)
                return;
            setError(loadError instanceof Error ? loadError.message : t("Не удалось загрузить реферальную программу"));
        }
        finally {
            if (sequence === listSequence.current)
                setListLoading(false);
        }
    }, [request, search, page]);
    const loadDetail = useCallback(async (phone: string) => {
        const sequence = ++detailSequence.current;
        setDetailLoading(true);
        setDetailError("");
        try {
            const result = await request<ReferralDetail>(`/admin/referrals/${encodeURIComponent(phone)}`);
            if (sequence === detailSequence.current)
                setDetail(result);
        }
        catch (loadError) {
            if (sequence === detailSequence.current)
                setDetailError(loadError instanceof Error ? loadError.message : t("Не удалось загрузить бонусы клиента"));
        }
        finally {
            if (sequence === detailSequence.current)
                setDetailLoading(false);
        }
    }, [request]);
    useEffect(() => {
        const timer = window.setTimeout(() => void loadSettings(), 0);
        return () => window.clearTimeout(timer);
    }, [loadSettings]);
    useEffect(() => {
        const timer = window.setTimeout(() => void loadList(), 0);
        return () => window.clearTimeout(timer);
    }, [loadList]);
    useEffect(() => {
        if (searchDraft.trim() === search)
            return;
        const timer = window.setTimeout(() => { setPage(0); setSearch(searchDraft.trim()); }, 300);
        return () => window.clearTimeout(timer);
    }, [searchDraft, search]);
    useEffect(() => {
        if (!selectedPhone)
            return;
        const timer = window.setTimeout(() => void loadDetail(selectedPhone), 0);
        return () => window.clearTimeout(timer);
    }, [selectedPhone, loadDetail]);
    const submitSearch = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setPage(0);
        setSearch(searchDraft.trim());
    };
    const settingsDirty = Boolean(settings && draft && JSON.stringify(toDraft(settings)) !== JSON.stringify(draft));
    const saveSettings = async (event: FormEvent) => {
        event.preventDefault();
        if (!draft || savingSettings || !canEdit)
            return;
        const referrerBonus = wholeNumber(draft.referrerBonus, 1_000_000);
        const inviteeBonus = wholeNumber(draft.inviteeBonus, 1_000_000);
        const minOrderAmount = wholeNumber(draft.minOrderAmount, 10_000_000);
        const maxBonusPaymentPercent = wholeNumber(draft.maxBonusPaymentPercent, 100);
        if (referrerBonus === null || inviteeBonus === null || minOrderAmount === null || maxBonusPaymentPercent === null) {
            onNotice(t("Введите целые числа без минуса. Процент — от 0 до 100."), "error");
            return;
        }
        setSavingSettings(true);
        try {
            const result = await request<ReferralSettings>("/admin/referrals/settings", {
                method: "PATCH",
                body: JSON.stringify({ enabled: draft.enabled, referrerBonus, inviteeBonus, minOrderAmount, maxBonusPaymentPercent }),
            });
            setSettings(result);
            setDraft(toDraft(result));
            onNotice(t("Условия реферальной программы сохранены"), "success");
        }
        catch (saveError) {
            onNotice(saveError instanceof Error ? saveError.message : t("Не удалось сохранить условия"), "error");
        }
        finally {
            setSavingSettings(false);
        }
    };
    const openReferrer = (phone: string) => {
        setSelectedPhone(phone);
        setDetail(null);
    };
    const closeReferrer = async () => {
        if (adjusting || !await closeAdjust())
            return;
        detailSequence.current += 1;
        setSelectedPhone(null);
        setDetail(null);
        setDetailError("");
    };
    const submitAdjust = async (event: FormEvent) => {
        event.preventDefault();
        if (!adjustDraft || !selectedPhone || adjusting || !canEdit)
            return;
        const amount = wholeNumber(adjustDraft.amount, 1_000_000);
        if (!amount) {
            onNotice(t("Введите сумму больше нуля"), "error");
            return;
        }
        setAdjusting(true);
        try {
            const result = await request<ReferralDetail>(`/admin/referrals/${encodeURIComponent(selectedPhone)}/adjust`, {
                method: "POST",
                body: JSON.stringify({ delta: adjustDraft.direction === "add" ? amount : -amount, reason: adjustDraft.reason.trim() }),
            });
            setAdjustDraft(null);
            setDetail(result);
            onNotice(t("Баланс бонусов изменён"), "success");
            void loadList();
        }
        catch (adjustError) {
            onNotice(adjustError instanceof Error ? adjustError.message : t("Не удалось изменить баланс"), "error");
        }
        finally {
            setAdjusting(false);
        }
    };
    if (selectedPhone) {
        return (<div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="outline" type="button" className="self-start" onClick={() => void closeReferrer()}>
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true"/>{t("Реферальная программа")}</Button>
          <Button variant="outline" type="button" onClick={() => void loadDetail(selectedPhone)} disabled={detailLoading}>
            <RefreshCw className="size-4 shrink-0" aria-hidden="true"/>
            {detailLoading ? t("Обновляем…") : t("Обновить")}
          </Button>
        </div>

        {detailError ? (<Card className="rounded-xl border border-destructive/20 bg-destructive/10 p-5 text-sm text-destructive" role="alert">
            <p>{detailError}</p>
            <Button variant="ghost" type="button" className="mt-3 font-semibold underline" onClick={() => void loadDetail(selectedPhone)}>{t("Повторить")}</Button>
          </Card>) : null}
        {!detailError && detailLoading && !detail ? <Card className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">{t("Загружаем бонусы клиента…")}</Card> : null}

        {detail ? <>
          <Card className="rounded-xl border border-border bg-card p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">{t("Бонусный счёт клиента")}</p>
                <h2 className="mt-1 text-xl font-semibold text-foreground">{detail.name || t("Без имени")}</h2>
                <a href={`tel:${detail.phone}`} className="mt-2 inline-block text-sm font-medium text-primary">{detail.phone}</a>
                <p className="mt-3 text-sm text-muted-foreground">{t("Промокод:")} <strong className="font-mono text-base tracking-wider text-foreground">{detail.code || "—"}</strong></p>
                {detail.referredBy ? <p className="mt-1 text-sm text-muted-foreground">{t("Пришёл по промокоду {0} от {1}", { "0": detail.referredBy.code || "—", "1": detail.referredBy.name || detail.referredBy.phone })}</p> : null}
              </div>
              {canEdit ? <Button type="button" onClick={() => setAdjustDraft({ direction: "add", amount: "", reason: "" })}>{t("Изменить баланс")}</Button> : null}
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-xl border border-border bg-muted/50 p-4"><dt className="text-xs text-muted-foreground">{t("Баланс бонусов")}</dt><dd className="mt-2 text-2xl font-semibold text-foreground">{formatMoney(detail.balance)}</dd></div>
              <div className="rounded-xl border border-border bg-muted/50 p-4"><dt className="text-xs text-muted-foreground">{t("Приглашено")}</dt><dd className="mt-2 text-2xl font-semibold text-foreground">{formatNumber(detail.stats.invited)}</dd></div>
              <div className="rounded-xl border border-border bg-muted/50 p-4"><dt className="text-xs text-muted-foreground">{t("Сделали заказ")}</dt><dd className="mt-2 text-2xl font-semibold text-foreground">{formatNumber(detail.stats.ordered)}</dd></div>
              <div className="rounded-xl border border-border bg-muted/50 p-4"><dt className="text-xs text-muted-foreground">{t("Заработано за друзей")}</dt><dd className="mt-2 text-2xl font-semibold text-foreground">{formatMoney(detail.stats.earned)}</dd></div>
            </dl>
          </Card>

          <Card className="gap-0 overflow-hidden rounded-md border py-0">
            <div className="border-b border-border p-5"><h3 className="font-semibold text-foreground">{t("Приглашённые друзья")}</h3></div>
            {detail.invitees.length ? <div className="overflow-x-auto">
              <Table className="w-full min-w-[680px] text-left text-sm">
                <TableHeader className="bg-muted/50"><TableRow><TableHead className="px-4 py-3">{t("Клиент")}</TableHead><TableHead className="px-4 py-3">{t("Пришёл")}</TableHead><TableHead className="px-4 py-3">{t("Заказы")}</TableHead><TableHead className="px-4 py-3">{t("Статус")}</TableHead><TableHead className="px-4 py-3 text-right">{t("Бонус")}</TableHead></TableRow></TableHeader>
                <TableBody className="divide-y divide-border">{detail.invitees.map((invitee) => <TableRow key={invitee.phone}>
                  <TableCell className="px-4 py-3"><strong className="block text-foreground">{invitee.name || t("Без имени")}</strong><span className="mt-1 block text-xs text-muted-foreground">{invitee.phone}</span></TableCell>
                  <TableCell className="px-4 py-3 text-muted-foreground">{formatDate(invitee.referredAt)}</TableCell>
                  <TableCell className="px-4 py-3 text-foreground">{t("Завершено: {0}", { "0": formatNumber(invitee.completedOrders) })}{invitee.activeOrders ? <span className="mt-1 block text-xs text-muted-foreground">{t("В работе: {0}", { "0": formatNumber(invitee.activeOrders) })}</span> : null}</TableCell>
                  <TableCell className="px-4 py-3"><Badge variant={statusVariant(invitee.status)}>{inviteeStatusLabels[invitee.status]}</Badge></TableCell>
                  <TableCell className="px-4 py-3 text-right font-semibold text-foreground">{invitee.reward ? formatMoney(invitee.reward) : "—"}</TableCell>
                </TableRow>)}</TableBody>
              </Table>
            </div> : <p className="p-8 text-center text-sm text-muted-foreground">{t("Клиент ещё никого не пригласил.")}</p>}
          </Card>

          <Card className="gap-0 overflow-hidden rounded-md border py-0">
            <div className="border-b border-border p-5"><h3 className="font-semibold text-foreground">{t("История бонусов")}</h3></div>
            {detail.history.length ? <div className="overflow-x-auto">
              <Table className="w-full min-w-[720px] text-left text-sm">
                <TableHeader className="bg-muted/50"><TableRow><TableHead className="px-4 py-3">{t("Дата")}</TableHead><TableHead className="px-4 py-3">{t("Операция")}</TableHead><TableHead className="px-4 py-3">{t("Комментарий")}</TableHead><TableHead className="px-4 py-3 text-right">{t("Сумма")}</TableHead><TableHead className="px-4 py-3 text-right">{t("Баланс")}</TableHead></TableRow></TableHeader>
                <TableBody className="divide-y divide-border">{detail.history.map((entry) => <TableRow key={entry.id}>
                  <TableCell className="px-4 py-3 text-muted-foreground">{formatDate(entry.createdAt)}</TableCell>
                  <TableCell className="px-4 py-3 text-foreground">{transactionLabels[entry.type] ?? entry.type}</TableCell>
                  <TableCell className="px-4 py-3 text-muted-foreground"><span className="block max-w-[320px] whitespace-normal">{entry.description || "—"}</span>{entry.actorName ? <span className="mt-1 block text-xs">{t("Сотрудник: {0}", { "0": entry.actorName })}</span> : null}</TableCell>
                  <TableCell className={`px-4 py-3 text-right font-semibold ${entry.delta > 0 ? "text-emerald-600" : "text-destructive"}`}>{formatSigned(entry.delta)}</TableCell>
                  <TableCell className="px-4 py-3 text-right text-foreground">{formatMoney(entry.balanceAfter)}</TableCell>
                </TableRow>)}</TableBody>
              </Table>
            </div> : <p className="p-8 text-center text-sm text-muted-foreground">{t("Операций с бонусами пока нет.")}</p>}
          </Card>
        </> : null}

        <EditorDialog open={Boolean(adjustDraft)} onClose={() => { if (!adjusting)
            void closeAdjust(); }} title={t("Изменить баланс бонусов")} description={detail ? t("Сейчас на счёте: {0}", { "0": formatMoney(detail.balance) }) : undefined}>
          {adjustDraft ? <form className="grid gap-4 p-4" onSubmit={submitAdjust}>
            <fieldset disabled={adjusting} className="contents">
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("Тип операции")}>
                <Button type="button" variant={adjustDraft.direction === "add" ? "default" : "outline"} aria-pressed={adjustDraft.direction === "add"} onClick={() => setAdjustDraft({ ...adjustDraft, direction: "add" })}>{t("Начислить")}</Button>
                <Button type="button" variant={adjustDraft.direction === "remove" ? "default" : "outline"} aria-pressed={adjustDraft.direction === "remove"} onClick={() => setAdjustDraft({ ...adjustDraft, direction: "remove" })}>{t("Списать")}</Button>
              </div>
              <Label className="grid gap-2">{t("Сумма, сом")}<Input required inputMode="numeric" type="number" min={1} max={1_000_000} step={1} value={adjustDraft.amount} onChange={(event) => setAdjustDraft({ ...adjustDraft, amount: event.target.value })}/></Label>
              <Label className="grid gap-2">{t("Причина")}<Input required minLength={3} maxLength={200} placeholder={t("Например: компенсация за задержку")} value={adjustDraft.reason} onChange={(event) => setAdjustDraft({ ...adjustDraft, reason: event.target.value })}/></Label>
              <DialogFooter>
                <Button type="button" variant="outline" disabled={adjusting} onClick={() => void closeAdjust()}>{t("Отменить")}</Button>
                <Button type="submit" disabled={adjusting}>{adjusting ? t("Сохраняем…") : adjustDraft.direction === "add" ? t("Начислить") : t("Списать")}</Button>
              </DialogFooter>
            </fieldset>
          </form> : null}
        </EditorDialog>
      </div>);
    }
    const numberField = (key: Exclude<keyof SettingsDraft, "enabled">, label: string, hint: string, max: number) => <Label className="grid content-start gap-2">
      <span>{label}</span>
      <Input required type="number" inputMode="numeric" min={0} max={max} step={1} value={draft?.[key] ?? ""} onChange={(event) => setDraft((current) => current ? { ...current, [key]: event.target.value } : current)}/>
      <span className="text-xs font-normal text-muted-foreground">{hint}</span>
    </Label>;
    return (<div className="space-y-6">
      <WorkspaceHeading title={t("Реферальная программа")} description={t("Личные промокоды клиентов, бонусы за приглашённых друзей и оплата заказов бонусами.")} action={<Button variant="outline" type="button" size="icon" aria-label={t("Обновить")} title={t("Обновить")} onClick={() => { void loadSettings(); void loadList(); }} disabled={listLoading}><RefreshCw className="size-4 shrink-0" aria-hidden="true"/></Button>}/>

      {summary ? <WorkspaceStats items={[
            { label: t("Приглашено друзей"), value: formatNumber(summary.invited), hint: t("Пригласили: {0}", { "0": formatNumber(summary.referrers) }) },
            { label: t("Сделали заказ"), value: formatNumber(summary.ordered), hint: t("Завершённый заказ от минимальной суммы") },
            { label: t("Начислено бонусов"), value: formatMoney(summary.issued), hint: t("Потрачено: {0}", { "0": formatMoney(summary.spent) }) },
            { label: t("На балансах клиентов"), value: formatMoney(summary.outstanding), hint: t("Можно потратить на заказы") },
        ]}/> : null}

      {draft ? <Card className="rounded-xl border border-border bg-card p-5 sm:p-6">
        <form className="grid gap-5" onSubmit={saveSettings}>
          <fieldset disabled={!canEdit || savingSettings} className="contents">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h3 className="font-semibold text-foreground">{t("Условия программы")}</h3>
                <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t("Бонус начисляется пригласившему, когда заказ друга завершён и его сумма не меньше минимальной. За одного друга — один раз.")}</p>
              </div>
              <Label className="flex items-center gap-3 rounded-lg border border-border px-3 py-2">
                <Switch checked={draft.enabled} onCheckedChange={(checked) => setDraft({ ...draft, enabled: checked })}/>
                <span>{draft.enabled ? t("Программа включена") : t("Программа выключена")}</span>
              </Label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {numberField("referrerBonus", t("Бонус за друга, сом"), t("Получает тот, кто пригласил"), 1_000_000)}
              {numberField("minOrderAmount", t("Минимальный заказ друга, сом"), t("Сумма блюд без учёта бонусов"), 10_000_000)}
              {numberField("inviteeBonus", t("Бонус новому клиенту, сом"), t("0 — не начислять"), 1_000_000)}
              {numberField("maxBonusPaymentPercent", t("Оплата бонусами, % заказа"), t("Сколько процентов заказа можно оплатить"), 100)}
            </div>
            <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">{settings?.updatedAt ? t("Изменено: {0}, {1}", { "0": formatDate(settings.updatedAt), "1": settings.updatedBy || "—" }) : t("Используются условия по умолчанию")}</p>
              {canEdit ? <div className="flex gap-2">
                <Button type="button" variant="outline" disabled={!settingsDirty || savingSettings} onClick={() => settings && setDraft(toDraft(settings))}>{t("Отменить")}</Button>
                <Button type="submit" disabled={!settingsDirty || savingSettings}>{savingSettings ? t("Сохраняем…") : t("Сохранить условия")}</Button>
              </div> : null}
            </div>
          </fieldset>
        </form>
      </Card> : null}

      <div className="flex items-center justify-between gap-2">
        <form className="flex min-w-0 flex-1 gap-2 sm:max-w-sm" onSubmit={submitSearch}>
          <Label className="relative min-w-0 flex-1">
            <span className="sr-only">{t("Найти клиента")}</span>
            <Search className="size-4 shrink-0 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true"/>
            <Input type="search" className="w-full pl-9" placeholder={t("Имя, телефон или промокод")} value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)}/>
          </Label>
        </form>
      </div>

      {error ? <Card className="rounded-xl border border-destructive/20 bg-destructive/10 p-5 text-sm text-destructive" role="alert">{error}</Card> : null}
      {!error && listLoading && !items.length ? <Card className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">{t("Загружаем приглашения…")}</Card> : null}

      {!error && items.length ? <Card className="gap-0 overflow-hidden rounded-md border py-0">
        <div className="hidden overflow-x-auto lg:block">
          <Table className="w-full min-w-[820px] text-left text-sm">
            <TableHeader className="bg-muted/50"><TableRow><TableHead className="px-4 py-3">{t("Клиент")}</TableHead><TableHead className="px-4 py-3">{t("Промокод")}</TableHead><TableHead className="px-4 py-3">{t("Приглашено")}</TableHead><TableHead className="px-4 py-3">{t("Заработано")}</TableHead><TableHead className="px-4 py-3">{t("Баланс")}</TableHead><TableHead className="px-4 py-3"><span className="sr-only">{t("Действие")}</span></TableHead></TableRow></TableHeader>
            <TableBody className="divide-y divide-border">{items.map((item) => <TableRow key={item.phone}>
              <TableCell className="px-4 py-3"><strong className="block text-foreground">{item.name || t("Без имени")}</strong><span className="mt-1 block text-xs text-muted-foreground">{item.phone}</span></TableCell>
              <TableCell className="px-4 py-3 font-mono font-semibold tracking-wider text-foreground">{item.code || "—"}</TableCell>
              <TableCell className="px-4 py-3 text-foreground"><strong>{formatNumber(item.invited)}</strong><span className="mt-1 block text-xs text-muted-foreground">{t("Сделали заказ: {0}", { "0": formatNumber(item.ordered) })}</span></TableCell>
              <TableCell className="px-4 py-3 font-semibold text-foreground">{formatMoney(item.earned)}</TableCell>
              <TableCell className="px-4 py-3 font-semibold text-foreground">{formatMoney(item.balance)}</TableCell>
              <TableCell className="px-4 py-3 text-right"><Button variant="outline" type="button" onClick={() => openReferrer(item.phone)}>{t("Открыть")}</Button></TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </div>
        <div className="divide-y divide-border lg:hidden">{items.map((item) => <article key={item.phone} className="p-4">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><strong className="block text-foreground">{item.name || t("Без имени")}</strong><span className="mt-1 block text-sm text-muted-foreground">{item.phone}</span></div><span className="shrink-0 rounded-md bg-muted px-2 py-1 font-mono text-sm font-semibold tracking-wider">{item.code || "—"}</span></div>
          <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-3 text-sm">
            <div><dt className="text-xs text-muted-foreground">{t("Приглашено")}</dt><dd className="mt-1 font-semibold text-foreground">{formatNumber(item.invited)} / {formatNumber(item.ordered)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">{t("Заработано")}</dt><dd className="mt-1 font-semibold text-foreground">{formatMoney(item.earned)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">{t("Баланс")}</dt><dd className="mt-1 font-semibold text-foreground">{formatMoney(item.balance)}</dd></div>
          </dl>
          <Button variant="outline" type="button" className="mt-4 w-full" onClick={() => openReferrer(item.phone)}>{t("Открыть")}</Button>
        </article>)}</div>
      </Card> : null}

      {!error && !listLoading && !items.length ? <Card className="rounded-xl border border-border bg-card p-10 text-center"><h2 className="font-semibold text-foreground">{search ? t("Ничего не найдено") : t("Приглашений пока нет")}</h2><p className="mt-1 text-sm text-muted-foreground">{search ? t("Проверьте имя, телефон или промокод.") : t("Здесь появятся клиенты, которые поделились своим промокодом.")}</p></Card> : null}
      <ListPagination total={total} page={page} pageSize={PAGE_SIZE} loading={listLoading} onPageChange={setPage}/>
    </div>);
}
