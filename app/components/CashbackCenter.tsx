"use client";
import { siteLocale, translateSite as t } from "../lib/site-i18n/store";
import { useSiteLanguage } from "../lib/site-i18n/react";

import { Icon } from "@mdi/react";
import { mdiArrowLeft, mdiCheckCircle, mdiChevronRight, mdiContentCopy, mdiGiftOutline, mdiLinkVariant, mdiTicketPercentOutline } from "@mdi/js";
import { type FormEvent, type PointerEvent as ReactPointerEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import "./cashback.css";

export type ReferralProgram = {
  enabled: boolean;
  referrerBonus: number;
  inviteeBonus: number;
  minOrderAmount: number;
  maxBonusPaymentPercent: number;
};
export type ReferralInviteeStatus = "registered" | "pending" | "ordered" | "rewarded";
export type ReferralAccount = {
  code: string;
  balance: number;
  program: ReferralProgram;
  stats: { invited: number; ordered: number; rewarded: number; earned: number };
  referredBy: { code: string } | null;
  canApplyCode: boolean;
  invitees: Array<{ phone: string; joinedAt: string | null; status: ReferralInviteeStatus; reward: number | null }>;
};
export type CashbackView = "home" | "code" | "share" | "bonuses" | "applied";
type ReferralSession = { phone: string; token: string } | null;

const REFERRAL_CODE_STORAGE_KEY = "losos.referral-code.v1";
const REFERRAL_CODE_TTL_MS = 30 * 24 * 60 * 60 * 1_000;

export const normalizeReferralCode = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
export const isReferralCode = (value: string) => /^[A-Z0-9]{4,16}$/.test(value);

/** A friend's code from an invitation link waits here until the visitor signs in. */
export function readStoredReferralCode() {
  try {
    const value = JSON.parse(window.localStorage.getItem(REFERRAL_CODE_STORAGE_KEY) || "null") as { code?: unknown; savedAt?: unknown } | null;
    const code = typeof value?.code === "string" ? normalizeReferralCode(value.code) : "";
    if (isReferralCode(code) && typeof value?.savedAt === "number" && Date.now() - value.savedAt < REFERRAL_CODE_TTL_MS) return code;
    window.localStorage.removeItem(REFERRAL_CODE_STORAGE_KEY);
  } catch {
    // Storage is optional; the code can still be typed by hand.
  }
  return "";
}
export function storeReferralCode(code: string) {
  try {
    window.localStorage.setItem(REFERRAL_CODE_STORAGE_KEY, JSON.stringify({ code, savedAt: Date.now() }));
  } catch {
    // Storage is optional; the code can still be typed by hand.
  }
}
export function clearStoredReferralCode() {
  try {
    window.localStorage.removeItem(REFERRAL_CODE_STORAGE_KEY);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

class ReferralRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
const responseMessage = (body: unknown, fallback: string) => {
  const message = (body as { message?: unknown } | null)?.message;
  const text = Array.isArray(message) ? message.join(", ") : typeof message === "string" ? message : "";
  return text ? t(text) : fallback;
};

/** Loads the signed-in customer's promo code, bonus balance and invitations. */
export function useReferralAccount(apiUrl: string, session: ReferralSession, onUnauthorized: () => void) {
  const [refreshIndex, setRefreshIndex] = useState(0);
  const sessionKey = session ? `${session.phone}:${session.token}` : "";
  const requestKey = sessionKey ? `${sessionKey}:${refreshIndex}` : "";
  const [snapshot, setSnapshot] = useState<{ sessionKey: string; requestKey: string; account: ReferralAccount | null; error: string } | null>(null);
  const unauthorized = useRef(onUnauthorized);
  useEffect(() => { unauthorized.current = onUnauthorized; }, [onUnauthorized]);
  useEffect(() => {
    if (!session || !requestKey) return;
    const controller = new AbortController();
    void fetch(`${apiUrl}/referrals/me?phone=${encodeURIComponent(session.phone)}`, {
      headers: { Authorization: `Bearer ${session.token}` },
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (response.status === 401) {
          controller.abort();
          unauthorized.current();
          return;
        }
        if (!response.ok) throw new Error(responseMessage(body, t("Не удалось загрузить бонусы")));
        setSnapshot({ sessionKey, requestKey, account: body as ReferralAccount, error: "" });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setSnapshot((current) => ({
          sessionKey,
          requestKey,
          account: current?.sessionKey === sessionKey ? current.account : null,
          error: error instanceof Error && error.message !== "Failed to fetch" ? error.message : t("Не удалось загрузить бонусы. Проверьте подключение."),
        }));
      });
    return () => controller.abort();
    // The session object is recreated on every render; its key carries the identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiUrl, requestKey]);
  const current = snapshot && sessionKey && snapshot.sessionKey === sessionKey ? snapshot : null;
  const reload = useCallback(() => setRefreshIndex((value) => value + 1), []);
  const apply = useCallback(async (code: string) => {
    if (!session) throw new ReferralRequestError(t("Войдите в профиль, чтобы применить промокод"), 401);
    const response = await fetch(`${apiUrl}/referrals/apply?phone=${encodeURIComponent(session.phone)}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    }).catch(() => null);
    if (!response) throw new ReferralRequestError(t("Нет соединения. Проверьте интернет и попробуйте ещё раз."), 0);
    const body = await response.json().catch(() => null);
    if (response.status === 401) {
      unauthorized.current();
      throw new ReferralRequestError(t("Сессия истекла. Войдите в профиль ещё раз."), 401);
    }
    if (!response.ok) throw new ReferralRequestError(responseMessage(body, t("Не удалось применить промокод")), response.status);
    const account = body as ReferralAccount;
    setSnapshot({ sessionKey, requestKey, account, error: "" });
    return account;
  }, [apiUrl, requestKey, session, sessionKey]);
  return {
    account: current?.account ?? null,
    error: current?.error ?? "",
    loading: Boolean(requestKey) && current?.requestKey !== requestKey,
    reload,
    apply,
  };
}

/** Public program terms, so guests see the real bonus before signing in. */
export function useReferralProgram(apiUrl: string, active: boolean) {
  const [program, setProgram] = useState<ReferralProgram | null>(null);
  const requested = useRef(false);
  useEffect(() => {
    if (!active || requested.current) return;
    requested.current = true;
    void fetch(`${apiUrl}/referrals/program`)
      .then((response) => response.ok ? response.json() : null)
      .then((body: ReferralProgram | null) => { if (body) setProgram(body); })
      .catch(() => { requested.current = false; });
  }, [active, apiUrl]);
  return program;
}

const money = (value: number) => new Intl.NumberFormat(siteLocale()).format(value) + t(" сом");
const shortDate = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat(siteLocale(), { day: "numeric", month: "long" }).format(date);
};
const russianPlural = new Intl.PluralRules("ru-RU");
function bonusBalanceTitle(count: number, language: string) {
  const formatted = new Intl.NumberFormat(siteLocale()).format(count);
  if (language === "en") return count === 1 ? t("У вас {0} бонус!", { 0: formatted }) : t("У вас {0} бонусов!", { 0: formatted });
  const form = russianPlural.select(count);
  if (form === "one") return t("У вас {0} бонус!", { 0: formatted });
  if (form === "few") return t("У вас {0} бонуса!", { 0: formatted });
  return t("У вас {0} бонусов!", { 0: formatted });
}

// A twelve-scallop badge drawn once; identical on the server and in the browser.
const BADGE_PATH = (() => {
  const points = 12;
  const round = (value: number) => value.toFixed(2);
  let path = "";
  for (let index = 0; index < points; index += 1) {
    const start = (index / points) * Math.PI * 2;
    const middle = ((index + 0.5) / points) * Math.PI * 2;
    const end = ((index + 1) / points) * Math.PI * 2;
    if (index === 0) path += `M${round(50 + 41 * Math.cos(start))} ${round(50 + 41 * Math.sin(start))}`;
    path += ` Q${round(50 + 53 * Math.cos(middle))} ${round(50 + 53 * Math.sin(middle))} ${round(50 + 41 * Math.cos(end))} ${round(50 + 41 * Math.sin(end))}`;
  }
  return `${path}Z`;
})();

function PercentBadge({ tone = "light" }: { tone?: "light" | "brand" }) {
  return <svg className={`cashback-badge cashback-badge-${tone}`} viewBox="0 0 100 100" aria-hidden="true">
    <path d={BADGE_PATH} />
    <g className="cashback-badge-mark">
      <circle cx="37" cy="37" r="7.5" />
      <circle cx="63" cy="63" r="7.5" />
      <path d="M64 31 36 69" />
    </g>
  </svg>;
}

export function BonusCoin({ className = "" }: { className?: string }) {
  const gradientId = `bonus-coin-${useId().replace(/:/g, "")}`;
  return <svg className={`bonus-coin ${className}`} viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <radialGradient id={gradientId} cx="35%" cy="30%" r="75%">
        <stop offset="0" stopColor="#FFB27D" />
        <stop offset=".55" stopColor="#FF6A21" />
        <stop offset="1" stopColor="#D93E00" />
      </radialGradient>
    </defs>
    <circle cx="32" cy="32" r="31" fill="#C23700" />
    <circle cx="32" cy="31" r="29" fill={`url(#${gradientId})`} />
    <circle cx="32" cy="31" r="23" fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="1.6" strokeDasharray="2.2 2.6" />
    <g fill="#fff" transform="translate(19 18) scale(.8125)">
      <path d="M0 4.5C0 2.015 2.015 0 4.5 0H7V7H0V4.5Z" />
      <path d="M11 0H13.5C15.985 0 18 2.015 18 4.5V7H11V0Z" />
      <path d="M0 11H7V18H4.5C2.015 18 0 15.985 0 13.5V11Z" />
      <path d="M11 11H18V13.5C18 15.985 15.985 18 13.5 18H11V11Z" />
    </g>
  </svg>;
}

const inviteeStatusLabel = (status: ReferralInviteeStatus) => ({
  registered: t("Ещё не заказывал"),
  pending: t("Заказ готовится"),
  ordered: t("Сделал заказ"),
  rewarded: t("Бонус начислен"),
})[status];

type CashbackCenterProps = {
  view: CashbackView | null;
  onViewChange: (view: CashbackView | null) => void;
  signedIn: boolean;
  program: ReferralProgram | null;
  account: ReferralAccount | null;
  accountLoading: boolean;
  accountError: string;
  onRetry: () => void;
  onRequireLogin: (next: CashbackView) => void;
  onApplyCode: (code: string) => Promise<unknown>;
  suggestedCode: string;
  codeNotice?: string;
};

type SheetDrag = { pointerId: number; startY: number; dy: number; lastY: number; lastTime: number; velocity: number };

// Lets a bottom sheet be pulled down by its body and dismissed, like a native sheet.
function useSheetDrag(onDismiss: () => void, locked: boolean) {
  const layerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<SheetDrag | null>(null);
  const sheetOf = () => layerRef.current?.querySelector<HTMLElement>(".cashback-sheet") ?? null;

  const reset = (sheet: HTMLElement) => {
    sheet.style.transition = "transform .22s cubic-bezier(.2,.8,.2,1)";
    sheet.style.transform = "";
    if (layerRef.current) layerRef.current.style.backgroundColor = "";
    window.setTimeout(() => { sheet.style.transition = ""; }, 230);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (locked || event.button !== 0) return;
    const sheet = sheetOf();
    const target = event.target as HTMLElement;
    if (!sheet || !sheet.contains(target) || sheet.scrollTop > 0) return;
    if (target.closest("input, textarea, select, button, a, label, output")) return;
    dragRef.current = { pointerId: event.pointerId, startY: event.clientY, dy: 0, lastY: event.clientY, lastTime: event.timeStamp, velocity: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
    sheet.style.transition = "none";
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const sheet = sheetOf();
    if (!drag || !sheet || drag.pointerId !== event.pointerId) return;
    const raw = event.clientY - drag.startY;
    // Upward pulls get a small resistance instead of moving freely.
    const dy = raw > 0 ? raw : raw / 6;
    const elapsed = Math.max(1, event.timeStamp - drag.lastTime);
    drag.velocity = (event.clientY - drag.lastY) / elapsed;
    drag.lastY = event.clientY;
    drag.lastTime = event.timeStamp;
    drag.dy = dy;
    sheet.style.transform = `translateY(${dy}px)`;
    const progress = Math.min(1, Math.max(0, dy) / Math.max(1, sheet.offsetHeight));
    if (layerRef.current) layerRef.current.style.backgroundColor = `rgba(17,17,17,${(0.38 * (1 - progress)).toFixed(3)})`;
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const sheet = sheetOf();
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (!sheet) return;
    const shouldClose = event.type === "pointerup" && (drag.dy > Math.min(140, sheet.offsetHeight * 0.3) || (drag.dy > 24 && drag.velocity > 0.5));
    if (!shouldClose) {
      reset(sheet);
      return;
    }
    sheet.style.transition = "transform .2s ease-in";
    sheet.style.transform = `translateY(${sheet.offsetHeight + 40}px)`;
    if (layerRef.current) {
      layerRef.current.style.transition = "background-color .2s ease-in";
      layerRef.current.style.backgroundColor = "rgba(17,17,17,0)";
    }
    window.setTimeout(onDismiss, 190);
  };

  return { ref: layerRef, onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd };
}

export function CashbackCenter({
  view,
  onViewChange,
  signedIn,
  program: publicProgram,
  account,
  accountLoading,
  accountError,
  onRetry,
  onRequireLogin,
  onApplyCode,
  suggestedCode,
  codeNotice = "",
}: CashbackCenterProps) {
  const language = useSiteLanguage();
  const program = account?.program ?? publicProgram;
  const [codeDraft, setCodeDraft] = useState("");
  const [codeError, setCodeError] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const [shareStatus, setShareStatus] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const sheetDrag = useSheetDrag(() => onViewChange("home"), codeBusy);
  const open = view !== null;
  const sheet = view && view !== "home" ? view : null;
  // The code field is prefilled each time its sheet opens, including from an invitation link.
  const [draftSheet, setDraftSheet] = useState<CashbackView | null>(null);
  if (sheet !== draftSheet) {
    setDraftSheet(sheet);
    if (sheet === "code") {
      setCodeDraft(suggestedCode);
      setCodeError("");
    }
  }

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.focus({ preventScroll: true });
    return () => previous?.focus?.({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || codeBusy) return;
      event.stopPropagation();
      onViewChange(sheet ? "home" : null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [codeBusy, onViewChange, open, sheet]);

  if (!open) return null;

  const inviteUrl = account?.code && typeof window !== "undefined" ? `${window.location.origin}/?ref=${encodeURIComponent(account.code)}` : "";
  const openSheet = (next: CashbackView) => {
    setCodeError("");
    setShareStatus(null);
    if (!signedIn && next !== "code") {
      onRequireLogin(next);
      return;
    }
    onViewChange(next);
  };
  const closeSheet = () => {
    if (codeBusy) return;
    onViewChange("home");
  };
  const submitCode = async (event: FormEvent) => {
    event.preventDefault();
    if (codeBusy) return;
    const code = normalizeReferralCode(codeDraft);
    if (!isReferralCode(code)) {
      setCodeError(t("Введите промокод друга"));
      return;
    }
    if (account?.code && code === account.code) {
      setCodeError(t("Нельзя применить собственный промокод"));
      return;
    }
    if (!signedIn) {
      storeReferralCode(code);
      onRequireLogin("code");
      return;
    }
    setCodeBusy(true);
    setCodeError("");
    try {
      await onApplyCode(code);
      clearStoredReferralCode();
      onViewChange("applied");
    } catch (error) {
      setCodeError(error instanceof Error ? error.message : t("Не удалось применить промокод"));
    } finally {
      setCodeBusy(false);
    }
  };
  const copyText = async (text: string, success: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setShareStatus({ tone: "success", text: success });
    } catch {
      setShareStatus({ tone: "error", text: t("Не удалось скопировать. Выделите текст и скопируйте вручную.") });
    }
  };
  const shareCode = async () => {
    if (!account?.code) return;
    const message = t("Заказывай суши в Накта суши с моим промокодом {0} — введи его в разделе «Кешбэк».", { 0: account.code });
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: t("Промокод Накта суши"), text: message, url: inviteUrl });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copyText(`${message}\n${inviteUrl}`, t("Приглашение скопировано — отправьте его другу"));
  };

  const heroText = !program
    ? t("Получайте бонусы за каждого нового пользователя")
    : program.enabled
      ? t("Получайте {0} бонусами за каждого друга, который закажет от {1}", { 0: money(program.referrerBonus), 1: money(program.minOrderAmount) })
      : t("Приглашения сейчас на паузе. Накопленными бонусами можно оплачивать заказы.");
  const canInvite = program?.enabled !== false;
  const codeLocked = Boolean(account && !account.canApplyCode);

  return <div className="cashback-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !codeBusy) onViewChange(null); }}>
    <div className="cashback-screen" role="dialog" aria-modal="true" aria-labelledby="cashback-title" ref={panelRef} tabIndex={-1}>
      <header className="cashback-hero">
        <div className="cashback-topbar">
          <button type="button" className="cashback-back" aria-label={t("Назад")} onClick={() => onViewChange(null)}><Icon path={mdiArrowLeft} size={1} aria-hidden="true" /></button>
          <h2 id="cashback-title">{t("Кешбэк")}</h2>
          <span aria-hidden="true" />
        </div>
        <PercentBadge />
        <h3>{t("Отправьте промокод другу")}</h3>
        <p>{heroText}</p>
      </header>

      <div className="cashback-body">
        <div className="cashback-actions">
          <button type="button" className="cashback-action" onClick={() => openSheet("code")}>
            <span className="cashback-action-icon"><Icon path={mdiTicketPercentOutline} size={0.95} aria-hidden="true" /></span>
            <span className="cashback-action-label">{t("Ввести промокод")}{account?.referredBy ? <small>{t("Применён: {0}", { 0: account.referredBy.code })}</small> : null}</span>
            <span className="cashback-action-arrow"><Icon path={mdiChevronRight} size={0.85} aria-hidden="true" /></span>
          </button>
          {canInvite ? <button type="button" className="cashback-action" onClick={() => openSheet("share")}>
            <span className="cashback-action-icon"><Icon path={mdiGiftOutline} size={0.95} aria-hidden="true" /></span>
            <span className="cashback-action-label">{t("Получить бонусы")}</span>
            <span className="cashback-action-arrow"><Icon path={mdiChevronRight} size={0.85} aria-hidden="true" /></span>
          </button> : null}
          <button type="button" className="cashback-action" onClick={() => openSheet("bonuses")}>
            <span className="cashback-action-icon cashback-action-coin"><BonusCoin /></span>
            <span className="cashback-action-label">{t("Мои бонусы")}</span>
            {account ? <b className="cashback-balance-pill">{new Intl.NumberFormat(siteLocale()).format(account.balance)}</b> : null}
            <span className="cashback-action-arrow"><Icon path={mdiChevronRight} size={0.85} aria-hidden="true" /></span>
          </button>
        </div>

        {!signedIn ? <section className="cashback-card cashback-signin">
          <p>{t("Войдите по номеру телефона — мы создадим ваш личный промокод и покажем, сколько друзей вы пригласили.")}</p>
          <button type="button" className="cashback-secondary" onClick={() => onRequireLogin("home")}>{t("Войти")}</button>
        </section> : null}

        {signedIn && accountError && !account ? <section className="cashback-card cashback-error" role="alert">
          <p>{accountError}</p>
          <button type="button" className="cashback-secondary" onClick={onRetry}>{t("Повторить")}</button>
        </section> : null}

        {signedIn && accountLoading && !account ? <section className="cashback-card cashback-loading" aria-live="polite">{t("Загружаем ваши бонусы…")}</section> : null}

        {account ? <section className="cashback-card" aria-labelledby="cashback-invites-title">
          <h4 id="cashback-invites-title">{t("Мои приглашения")}</h4>
          <dl className="cashback-stats">
            <div><dt>{t("Пригласили")}</dt><dd>{new Intl.NumberFormat(siteLocale()).format(account.stats.invited)}</dd></div>
            <div><dt>{t("Сделали заказ")}</dt><dd>{new Intl.NumberFormat(siteLocale()).format(account.stats.ordered)}</dd></div>
            <div><dt>{t("Получено")}</dt><dd>{money(account.stats.earned)}</dd></div>
          </dl>
          {account.invitees.length ? <ul className="cashback-invitees">
            {account.invitees.map((invitee, index) => <li key={`${invitee.phone}-${index}`}>
              <span><b>{invitee.phone}</b>{invitee.joinedAt ? <small>{t("С нами с {0}", { 0: shortDate(invitee.joinedAt) })}</small> : null}</span>
              <em className={`cashback-status cashback-status-${invitee.status}`}>{invitee.status === "rewarded" && invitee.reward ? `+${money(invitee.reward)}` : inviteeStatusLabel(invitee.status)}</em>
            </li>)}
          </ul> : <p className="cashback-empty">{t("Пока никто не пришёл по вашему промокоду. Отправьте его друзьям — бонусы придут после их первого заказа.")}</p>}
        </section> : null}

        {program?.enabled !== false ? <section className="cashback-card" aria-labelledby="cashback-rules-title">
          <h4 id="cashback-rules-title">{t("Как это работает")}</h4>
          <ol className="cashback-steps">
            <li>{t("Отправьте другу свой промокод или ссылку-приглашение.")}</li>
            <li>{program ? t("Друг вводит промокод и делает заказ от {0}.", { 0: money(program.minOrderAmount) }) : t("Друг вводит промокод и делает первый заказ.")}</li>
            <li>{program ? t("Когда заказ выполнен, вам начисляется {0} бонусами.", { 0: money(program.referrerBonus) }) : t("Когда заказ выполнен, вам начисляются бонусы.")}</li>
          </ol>
          {program ? <p className="cashback-footnote">{t("1 бонус = 1 сом. Бонусами можно оплатить до {0}% заказа.", { 0: program.maxBonusPaymentPercent })}</p> : null}
        </section> : null}
      </div>

      {canInvite ? <footer className="cashback-footer">
        <button type="button" className="cashback-primary" onClick={() => openSheet("share")}>{t("Пригласить друзей")}</button>
      </footer> : null}

      {sheet ? <div {...sheetDrag} className={`cashback-sheet-layer${sheet === "bonuses" || sheet === "applied" ? " compact" : ""}`} onMouseDown={(event) => { if (event.target === event.currentTarget) closeSheet(); }}>
        {sheet === "code" ? <form className="cashback-sheet" role="dialog" aria-modal="true" aria-labelledby="cashback-code-title" onSubmit={submitCode}>
          <span className="cashback-grabber" aria-hidden="true" />
          <h3 id="cashback-code-title">{t("Введите промокод")}</h3>
          <label className="cashback-field">
            <span className="sr-only">{t("Промокод")}</span>
            <input
              value={account?.referredBy ? account.referredBy.code : codeDraft}
              onChange={(event) => { setCodeDraft(normalizeReferralCode(event.target.value)); setCodeError(""); }}
              placeholder={t("Промокод")}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={16}
              readOnly={codeLocked}
              aria-invalid={Boolean(codeError)}
              aria-describedby="cashback-code-note"
              autoFocus={!codeLocked}
            />
          </label>
          <p id="cashback-code-note" className={codeError || codeNotice ? "cashback-note error" : "cashback-note"} role={codeError || codeNotice ? "alert" : undefined}>
            {codeError || codeNotice || (account?.referredBy
              ? t("Вы уже применили промокод друга")
              : codeLocked
                ? (program?.enabled === false ? t("Приглашения сейчас на паузе") : t("Промокод друга можно применить только до первого выполненного заказа"))
                : program?.inviteeBonus
                  ? t("После первого заказа от {0} вы получите {1} бонусами.", { 0: money(program.minOrderAmount), 1: money(program.inviteeBonus) })
                  : "")}
          </p>
          <div className="cashback-sheet-footer">
            {codeLocked
              ? <button type="button" className="cashback-primary" onClick={closeSheet}>{t("Понятно")}</button>
              : <button type="submit" className="cashback-primary" disabled={codeBusy || !codeDraft}>{codeBusy ? t("Применяем…") : t("Применить")}</button>}
          </div>
        </form> : null}

        {sheet === "share" ? <div className="cashback-sheet" role="dialog" aria-modal="true" aria-labelledby="cashback-share-title">
          <span className="cashback-grabber" aria-hidden="true" />
          <PercentBadge tone="brand" />
          <h3 id="cashback-share-title" className="cashback-share-title">{t("Отправьте промокод другу")}<br />{t("на получение бонусов")}</h3>
          <div className="cashback-field cashback-code-field">
            <output aria-label={t("Ваш промокод")}>{account?.code || (accountLoading ? "…" : "")}</output>
            <button type="button" aria-label={t("Скопировать промокод")} title={t("Скопировать промокод")} disabled={!account?.code} onClick={() => account?.code && void copyText(account.code, t("Промокод скопирован"))}><Icon path={mdiContentCopy} size={1} aria-hidden="true" /></button>
          </div>
          <p className={`cashback-note${shareStatus?.tone === "error" || (!account && accountError) ? " error" : shareStatus ? " success" : ""}`} aria-live="polite">
            {shareStatus?.text || (!account && accountError ? accountError : program?.enabled ? t("Друг получит промокод, а вы — {0} после его заказа от {1}.", { 0: money(program.referrerBonus), 1: money(program.minOrderAmount) }) : "")}
          </p>
          {inviteUrl ? <button type="button" className="cashback-link-button" onClick={() => void copyText(inviteUrl, t("Ссылка-приглашение скопирована"))}><Icon path={mdiLinkVariant} size={0.8} aria-hidden="true" />{t("Скопировать ссылку-приглашение")}</button> : null}
          <div className="cashback-sheet-footer">
            <button type="button" className="cashback-primary" disabled={!account?.code} onClick={() => void shareCode()}>{t("Отправить промокод")}</button>
          </div>
        </div> : null}

        {sheet === "bonuses" ? <div className="cashback-sheet" role="dialog" aria-modal="true" aria-labelledby="cashback-bonus-title">
          <span className="cashback-grabber" aria-hidden="true" />
          <BonusCoin className="cashback-sheet-coin" />
          <h3 id="cashback-bonus-title">{account ? bonusBalanceTitle(account.balance, language) : accountError || t("Загружаем ваши бонусы…")}</h3>
          {program ? <p className="cashback-sheet-text">{t("1 бонус = 1 сом. Бонусами можно оплатить до {0}% заказа.", { 0: program.maxBonusPaymentPercent })}</p> : null}
          <button type="button" className="cashback-primary" onClick={closeSheet}>{t("Понятно")}</button>
        </div> : null}

        {sheet === "applied" ? <div className="cashback-sheet" role="dialog" aria-modal="true" aria-labelledby="cashback-applied-title">
          <span className="cashback-grabber" aria-hidden="true" />
          <span className="cashback-success-icon"><Icon path={mdiCheckCircle} size={2.2} aria-hidden="true" /></span>
          <h3 id="cashback-applied-title">{t("Промокод друга применён!")}</h3>
          {program ? <p className="cashback-sheet-text">{program.inviteeBonus
            ? t("Сделайте заказ от {0} — вы получите {1} бонусами, а ваш друг — {2}.", { 0: money(program.minOrderAmount), 1: money(program.inviteeBonus), 2: money(program.referrerBonus) })
            : t("Сделайте заказ от {0}, и ваш друг получит {1} бонусами.", { 0: money(program.minOrderAmount), 1: money(program.referrerBonus) })}</p> : null}
          <button type="button" className="cashback-primary" onClick={closeSheet}>{t("Понятно")}</button>
        </div> : null}
      </div> : null}
    </div>
  </div>;
}
