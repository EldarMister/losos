"use client";
import { translateAdmin as t } from "./i18n/store";
import { useAdminLanguage, useInitializeAdminLanguage, AdminLanguageMenu } from "./i18n/react";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Moon, Sun, ShieldAlert } from "lucide-react";
import { AdminConfirmationDialog } from "./AdminConfirmationDialog";
import { AdminNavigation, adminSections } from "./AdminNavigation";
import { AdminLogin } from "./AdminLogin";
import { AdminAccessContext, type Staff } from "./admin-access";
import { adminFetch, adminApiUrl } from "./admin-api";
import { ADMIN_SESSION_KEY, clearAdminSession, readAdminSession, saveAdminSession } from "./admin-session";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "./ui/sidebar";
import { Separator } from "./ui/separator";
import { AdminCommandSearch } from "./AdminCommandSearch";
import { AdminSelect } from "./AdminSelect";
import { Button } from "./ui/button";
import { Card, CardContent } from "./ui/card";
import { AnalyticsView } from "./AnalyticsView";
import { CategoriesView } from "./CategoriesView";
import { MenuWorkspace } from "./MenuWorkspace";
import OrdersWorkspace from "./OrdersWorkspace";
import { PromotionsWorkspace } from "./PromotionsWorkspace";
import { ReferralsWorkspace } from "./ReferralsWorkspace";
import { SettingsWorkspace } from "./SettingsWorkspace";
import { UsersWorkspace } from "./UsersWorkspace";
import { ProfileView } from "./ProfileView";
import { StaffWorkspace } from "./StaffWorkspace";
import { OverviewView } from "./OverviewView";
import { AdminNotifications, disconnectAdminDevice } from "./components/AdminNotifications";
import { confirmAdminNavigation } from "./use-unsaved-changes";
import type { AdminRequest, AdminSection, Region } from "./admin-types";
type Notice = {
    message: string;
    tone: "success" | "error";
};
const ADMIN_REGION_KEY = "nakta-admin-region";
export function AdminApp() { useAdminLanguage(); return <><AdminWorkspace /><AdminConfirmationDialog /></>; }
function AdminWorkspace() {
    const language = useAdminLanguage();
    useInitializeAdminLanguage();
    useEffect(() => { const previous = document.documentElement.lang; document.documentElement.lang = language; return () => { document.documentElement.lang = previous; }; }, [language]);
    const [hydrated, setHydrated] = useState(false);
    const [token, setToken] = useState("");
    const [staff, setStaff] = useState<Staff | null>(null);
    const [section, setSection] = useState<AdminSection>("orders");
    const [regions, setRegions] = useState<Region[]>([]);
    const [region, setRegion] = useState("bishkek");
    const [notice, setNotice] = useState<Notice | null>(null);
    const [dark, setDark] = useState(false);
    const [authError, setAuthError] = useState("");
    const [loginNotice, setLoginNotice] = useState("");
    const [refresh, setRefresh] = useState(0);
    const tokenRef = useRef(token);
    const acceptedUrl = useRef("");
    const can = useCallback((permission: string) => !permission || !!staff && (staff.role === "OWNER" || staff.effectivePermissions.includes(permission)), [staff]);
    const onNotice = useCallback((message: string, tone: "success" | "error" = "success") => setNotice({ message, tone }), []);
    const clearSession = useCallback(() => { clearAdminSession(tokenRef.current); tokenRef.current = ""; try {
        sessionStorage.removeItem("losos-admin-token");
    }
    catch { /* Local UI must still clear when browser storage is unavailable. */ } setToken(""); setStaff(null); setRegions([]); setNotice(null); setAuthError(""); window.dispatchEvent(new Event("admin:logout")); }, []);
    const refreshAuth = useCallback(async () => {
        const activeToken = tokenRef.current;
        if (!activeToken)
            return;
        try {
            const next = await adminFetch<Staff>("/admin/auth/me", activeToken);
            if (tokenRef.current === activeToken) {
                setStaff(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
                setAuthError("");
            }
        }
        catch (e) {
            if (tokenRef.current !== activeToken)
                return;
            if ((e as {
                status?: number;
            }).status === 401)
                clearSession();
            else
                setAuthError(e instanceof Error ? e.message : t("Не удалось проверить доступ"));
        }
    }, [clearSession]);
    const request = useCallback(async <T,>(path: string, init?: RequestInit): Promise<T> => {
        try {
            return await adminFetch<T>(path, token, init);
        }
        catch (e) {
            if (tokenRef.current === token) {
                const status = (e as {
                    status?: number;
                }).status;
                if (status === 401)
                    clearSession();
                if (status === 403) {
                    void refreshAuth();
                    onNotice(t("Доступ к этому действию закрыт. Права обновляются."), "error");
                }
            }
            throw e;
        }
    }, [token, clearSession, refreshAuth, onNotice]);
    useEffect(() => { queueMicrotask(() => { acceptedUrl.current = window.location.href; const initialToken = readAdminSession(); tokenRef.current = initialToken; setToken(initialToken); try {
        const savedRegion = localStorage.getItem(ADMIN_REGION_KEY);
        if (savedRegion)
            setRegion(savedRegion);
        setDark(localStorage.getItem("nakta-admin-theme") === "dark");
    }
    catch { /* Browser preferences are optional when storage is blocked. */ } const next = new URLSearchParams(window.location.search).get("section"); if (adminSections.some(s => s.id === next))
        setSection(next as AdminSection);
    else if (new URLSearchParams(window.location.search).has("order"))
        setSection("orders"); setHydrated(true); }); }, []);
    useEffect(() => { const syncSession = (event: StorageEvent) => { if (event.key !== ADMIN_SESSION_KEY && event.key !== null)
        return; if (event.newValue === null) {
        clearSession();
        return;
    } const next = readAdminSession(); if (next === tokenRef.current)
        return; if (!next) {
        clearSession();
        return;
    } window.dispatchEvent(new Event("admin:logout")); tokenRef.current = next; setStaff(null); setRegions([]); setNotice(null); setAuthError(""); setLoginNotice(""); setToken(next); }; window.addEventListener("storage", syncSession); return () => window.removeEventListener("storage", syncSession); }, [clearSession]);
    useEffect(() => { if (!token)
        return; const id = window.setTimeout(() => void refreshAuth(), 0); const timer = window.setInterval(() => void refreshAuth(), 15000); const focus = () => void refreshAuth(); window.addEventListener("focus", focus); return () => { clearTimeout(id); clearInterval(timer); window.removeEventListener("focus", focus); }; }, [token, refreshAuth]);
    useEffect(() => { document.documentElement.classList.toggle("dark", dark); return () => document.documentElement.classList.remove("dark"); }, [dark]);
    useEffect(() => { if (!token || !staff)
        return; let active = true; const task = setTimeout(() => void request<Region[]>("/admin/settings").then(items => { if (!active || tokenRef.current !== token)
        return; setRegions(items); setRegion(current => items.some(i => i.slug === current) ? current : items[0]?.slug || "bishkek"); }).catch(e => { if (active && tokenRef.current === token)
        onNotice(e instanceof Error ? e.message : t("Не удалось загрузить города"), "error"); }), 0); return () => { active = false; clearTimeout(task); }; }, [request, token, staff, onNotice]);
    useEffect(() => { if (!hydrated || !regions.some(item => item.slug === region))
        return; try {
        localStorage.setItem(ADMIN_REGION_KEY, region);
    }
    catch { /* Selecting a city still works when storage is blocked. */ } }, [hydrated, regions, region]);
    useEffect(() => { if (!notice)
        return; const timer = setTimeout(() => setNotice(null), 6000); return () => clearTimeout(timer); }, [notice]);
    useEffect(() => { if (!token)
        return; const refreshRegions = () => { void request<Region[]>("/admin/settings").then(items => { if (tokenRef.current === token)
        setRegions(items); }).catch(e => { if (tokenRef.current === token)
        onNotice(e instanceof Error ? e.message : t("Не удалось обновить города"), "error"); }); }; window.addEventListener("admin:regions-changed", refreshRegions); return () => window.removeEventListener("admin:regions-changed", refreshRegions); }, [request, token, onNotice]);
    const allowed = adminSections.find(s => s.id === section);
    const hasAccess = allowed && can(allowed.permission);
    const selectSection = async (next: AdminSection) => { if (!await confirmAdminNavigation())
        return; setSection(next); const url = new URL(window.location.href); url.searchParams.set("section", next); url.searchParams.delete("order"); window.history.pushState({}, "", url); acceptedUrl.current = url.href; };
    const openOrder = (id: string) => { setSection("orders"); const url = new URL(window.location.href); url.searchParams.set("section", "orders"); url.searchParams.set("order", id); window.history.pushState({}, "", url); acceptedUrl.current = url.href; window.dispatchEvent(new CustomEvent("admin:open-order", { detail: { id } })); };
    useEffect(() => { const pop = async () => { const next = new URLSearchParams(window.location.search).get("section"); if (adminSections.some(s => s.id === next)) {
        const requested = window.location.href;
        if (await confirmAdminNavigation()) {
            acceptedUrl.current = requested;
            setSection(next as AdminSection);
        }
        else if (acceptedUrl.current)
            window.history.pushState({}, "", acceptedUrl.current);
    } }; window.addEventListener("popstate", pop); return () => window.removeEventListener("popstate", pop); }, []);
    const login = (nextToken: string, nextStaff: Staff) => { saveAdminSession(nextToken); tokenRef.current = nextToken; setToken(nextToken); setStaff(nextStaff); setAuthError(""); setLoginNotice(""); const query = new URLSearchParams(window.location.search); if (query.has("order"))
        setSection("orders");
    else if (!query.has("section")) {
        setSection(nextStaff.role === "MANAGER" ? "orders" : "dashboard");
    } };
    const logout = async () => {
        if (!await confirmAdminNavigation())
            return;
        const activeToken = tokenRef.current;
        if (!activeToken)
            return;
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 5000);
        const revoked = adminFetch("/admin/auth/logout", activeToken, { method: "POST", keepalive: true, signal: controller.signal }).then(() => true).catch(() => false).finally(() => clearTimeout(timeout));
        const disconnected = disconnectAdminDevice(adminApiUrl, activeToken).catch(() => undefined);
        clearSession();
        setLoginNotice(t("Вы вышли на этом устройстве. Завершаем сеанс на сервере\u2026"));
        const [serverRevoked] = await Promise.all([revoked, disconnected]);
        if (!tokenRef.current)
            setLoginNotice(serverRevoked ? t("Вы вышли из панели. Серверный сеанс завершён.") : t("Вы вышли на этом устройстве. Сервер недоступен: завершение серверного сеанса не подтверждено."));
    };
    const access = useMemo(() => ({ staff, can }), [staff, can]);
    if (!hydrated)
        return <div className="admin-root min-h-dvh" role="status" aria-label={t("Загрузка панели")}/>;
    if (!token)
        return <div lang={language} className={`admin-root ${dark ? "dark" : ""}`}><AdminLogin onLogin={login} notice={loginNotice}/></div>;
    if (!staff)
        return <div className={`admin-root grid min-h-dvh place-items-center p-6 ${dark ? "dark" : ""}`}><Card><CardContent className="grid gap-4 p-6"><p>{authError || t("Проверяем доступ\u2026")}</p>{authError && <><Button onClick={() => void refreshAuth()}>{t("Повторить")}</Button><Button variant="outline" onClick={clearSession}>{t("Вернуться ко входу")}</Button></>}</CardContent></Card></div>;
    const viewProps = { region, request: request as AdminRequest, onNotice };
    return <AdminAccessContext.Provider value={access}><div lang={language} className={`admin-root ${dark ? "dark" : ""}`}><SidebarProvider className="min-h-dvh" style={{ "--sidebar-width": "14.5rem", "--sidebar-width-icon": "3rem", "--header-height": "3.5rem" } as React.CSSProperties}>
 <AdminNavigation active={section} onSelect={selectSection} onLogout={() => void logout()}/><SidebarInset>
 <header className="admin-header sticky top-0 z-30 flex min-h-(--header-height) sm:h-(--header-height) shrink-0 items-center border-b bg-background transition-[width,height] ease-linear"><div className="flex w-full flex-wrap items-center gap-1 px-4 py-3 lg:gap-2 lg:px-6"><SidebarTrigger className="-ml-1" aria-label={t("Переключить меню")}/><Separator orientation="vertical" className="mx-2 data-vertical:h-4 data-vertical:self-center"/><div className="order-last mt-2 w-full min-w-0 sm:order-none sm:mt-0 sm:max-w-sm sm:flex-1"><AdminCommandSearch onSelect={selectSection}/></div><div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">{regions.length > 0 && <div className="w-28 sm:w-40"><AdminSelect aria-label={t("Город")} value={region} options={regions.map(item => ({ value: item.slug, label: item.name }))} onValueChange={async (next) => { if (await confirmAdminNavigation())
        setRegion(next); }}/></div>}<Button variant="outline" size="icon" aria-label={dark ? t("Светлая тема") : t("Тёмная тема")} title={dark ? t("Светлая тема") : t("Тёмная тема")} onClick={() => { setDark(!dark); localStorage.setItem("nakta-admin-theme", !dark ? "dark" : "light"); }}>{dark ? <Sun className="size-4" aria-hidden="true"/> : <Moon className="size-4" aria-hidden="true"/>}</Button><AdminLanguageMenu /><AdminNotifications staffId={staff.id} token={token} apiUrl={adminApiUrl} canViewOrders={can("orders.view")} onOrdersChanged={() => setRefresh(v => v + 1)} onAccessRevoked={() => void refreshAuth()} onOpenOrder={openOrder}/></div></div></header>
 {authError && <div className="mx-4 mt-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" role="alert">{authError}</div>}
 <section aria-label={t("Рабочая область")} className="@container/main flex w-full min-w-0 flex-1 flex-col gap-4 px-4 py-4 md:gap-6 md:py-6 lg:px-6">{["dashboard", "analytics", "staff", "profile"].includes(section) && <h1 className="text-2xl font-bold tracking-tight">{allowed?.label}</h1>}
 <div className="admin-page-enter" key={`${section}:${region}:${staff.effectivePermissions.join(",")}`}>
 {!hasAccess ? <Card><CardContent className="grid justify-items-start gap-4 p-8"><ShieldAlert className="size-8 text-muted-foreground"/><h2 className="text-lg font-semibold">{t("Нет доступа к разделу")}</h2><p className="text-sm text-muted-foreground">{t("Обратитесь к владельцу, если этот раздел нужен для работы.")}</p><Button onClick={() => selectSection(adminSections.find(s => can(s.permission))?.id || "profile")}>{t("Открыть доступный раздел")}</Button></CardContent></Card> : <>
 {section === "dashboard" && <OverviewView {...viewProps} refresh={refresh} onSelect={selectSection} onOpenOrder={openOrder}/>}
 {section === "orders" && <OrdersWorkspace {...viewProps}/>}
 {section === "analytics" && <AnalyticsView {...viewProps}/>}
 {(section === "menu" || section === "modifiers" || section === "kits") && <MenuWorkspace {...viewProps} mode={section === "menu" ? "products" : section}/>}
 {section === "categories" && <CategoriesView {...viewProps}/>}
 {section === "users" && <UsersWorkspace {...viewProps}/>}
 {section === "promotions" && <PromotionsWorkspace {...viewProps}/>}
 {section === "referrals" && <ReferralsWorkspace request={request} onNotice={onNotice}/>}
 {(section === "settings" || section === "cities" || section === "hours") && <SettingsWorkspace {...viewProps} onRegionRemoved={id => { setRegions(items => items.filter(item => item.id !== id)); if (regions.find(item => item.id === id)?.slug === region) {
            const next = regions.find(item => item.id !== id);
            if (next)
                setRegion(next.slug);
        } }} initialTab={section === "cities" ? "cities" : section === "hours" ? "hours" : "basic"} regions={regions} onRegionUpdated={updated => setRegions(items => items.map(item => item.id === updated.id ? { ...item, ...updated } : item))} onSelectRegion={setRegion}/>}
 {section === "staff" && <StaffWorkspace request={request} onNotice={onNotice} onAccessChanged={() => void refreshAuth()}/>}
 {section === "profile" && <ProfileView request={request} onNotice={onNotice}/>}
 </>}
 </div></section>
 </SidebarInset></SidebarProvider>{notice && <div className={`fixed right-4 bottom-4 left-4 z-[100] rounded-xl border bg-popover p-4 text-sm shadow-lg sm:left-auto sm:max-w-md ${notice.tone === "error" ? "text-destructive" : "text-foreground"}`} role={notice.tone === "error" ? "alert" : "status"}>{notice.message}</div>}</div></AdminAccessContext.Provider>;
}
