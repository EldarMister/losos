"use client";
import { siteLocale, translateSite as t } from "../lib/site-i18n/store";
import { ANDROID_APP_URL } from "../lib/site-links";
import { DEFAULT_SITE_CONTACTS, contactPhoneHref, instagramHref, readSiteContacts, type SiteContacts } from "../lib/site-settings";
import { useSiteLanguage, useInitializeSiteLanguage } from "../lib/site-i18n/react";
/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Icon } from "@mdi/react";
import {
  mdiAccountOutline,
  mdiAccountCircleOutline,
  mdiArrowLeft,
  mdiCashMultiple,
  mdiCheckCircle,
  mdiChevronRight,
  mdiClipboardTextOutline,
  mdiCloseCircle,
  mdiCogOutline,
  mdiCreditCardOutline,
  mdiDoorOpen,
  mdiFileDocumentOutline,
  mdiFish,
  mdiFoodTakeoutBoxOutline,
  mdiInformationOutline,
  mdiLogout,
  mdiMapMarker,
  mdiMapMarkerOutline,
  mdiMessageTextOutline,
  mdiMessageReplyTextOutline,
  mdiOfficeBuildingOutline,
  mdiPhoneOutline,
  mdiShieldAccountOutline,
  mdiShoppingOutline,
  mdiStairs,
  mdiWalletOutline,
  mdiInstagram,
  mdiEmailOutline,
} from "@mdi/js";
import { lazy, Suspense, type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Category, type Product } from "../data/catalog";
import { categoryImage } from "../lib/category-image";
import { CATALOG_UPDATED_EVENT, CATALOG_UPDATE_STORAGE_KEY } from "../lib/catalog-sync";
import { aggregateProductKitItems, selectedKitQuantity } from "../lib/product-kit";
import type { DeliveryLocation } from "./YandexDeliveryMap";
import { NumberTicker } from "./NumberTicker";
import { TurnstileWidget } from "./TurnstileWidget";
import { SiteLanguageSelector } from "./SiteLanguageSelector";
import { ProductSheet } from "./ProductSheet";
import { BonusCoin, CashbackCenter, type CashbackView, clearStoredReferralCode, isReferralCode, normalizeReferralCode, readStoredReferralCode, storeReferralCode, useReferralAccount, useReferralProgram } from "./CashbackCenter";

const YandexDeliveryMap = lazy(() => import("./YandexDeliveryMap").then(({ YandexDeliveryMap: Map }) => ({ default: Map })));
const YandexPickupMap = lazy(() => import("./YandexDeliveryMap").then(({ YandexPickupMap: Map }) => ({ default: Map })));

type SelectedModifier = {
  groupId: string;
  groupTitle: string;
  itemId: string;
  itemName: string;
  price: number;
  quantity: number;
  priceScope: "per-product" | "per-line";
};
type ModifierSelections = Record<string, Record<string, number>>;
type CartLine = {
  key: string;
  product: Product;
  quantity: number;
  unitPrice: number;
  modifiers: SelectedModifier[];
};
type PendingCartLine = {
  product: Product;
  quantity: number;
  modifiers: SelectedModifier[];
};
type DeliveryType = "delivery" | "pickup";
type PickupLocationOption = {
  id: number;
  title?: string;
  address: string;
  workingHours?: string;
  latitude?: number | null;
  longitude?: number | null;
  yandexUrl?: string;
  enabled?: boolean;
  sortOrder?: number;
};
type RegionOption = {
  enabled?: boolean;
  slug: string;
  name: string;
  menuSourceRegionSlug?: string | null;
  contactPhone?: string;
  supportPhone?: string;
  supportUrl?: string;
  contactEmail?: string;
  contactAddress?: string;
  pickupAddress?: string;
  pickupYandexUrl?: string;
  pickupWorkingHours?: string;
  pickupLocations?: PickupLocationOption[];
  deliveryOpenTime?: string;
  deliveryCloseTime?: string;
  deliveryIs24Hours?: boolean;
  deliveryWorkingDays?: number[];
  freeDeliveryThreshold?: number;
  deliveryFee?: number;
  estimatedDeliveryMinutes?: number;
  minimumOrderAmount?: number;
  maximumOrderAmount?: number;
  deliveryZone?: Array<{ latitude: number; longitude: number }>;
  freeKitItems?: FreeKitItem[] | null;
  kitCatalog?: FreeKitItem[];
  toppingProductIds?: number[] | null;
};
type FreeKitItem = {
  id: string;
  name: string;
  image: string;
  defaultQuantity: number;
  enabled?: boolean;
};
type Promotion = { id: number; title: string; image: string; cta?: string; ctaUrl?: string };
type CheckoutForm = {
  customerName: string;
  phone: string;
  apartment: string;
  entrance: string;
  floor: string;
  intercom: string;
  comment: string;
  paymentMethod: "cash" | "card_on_delivery";
};
type PosProgress = { itemsTotal: number; itemsReady: number; itemsRejected: number };
type PlacedOrder = {
  id: string;
  orderNumber?: number;
  total: number;
  bonusPaid?: number;
  status: string;
  posStatus?: string | null;
  posProgress?: PosProgress;
};
type PhoneAuthMethod = "choose" | "sms";
type StoredPhoneAuthSession = {
  phone: string;
  verificationToken: string;
  expiresAt: number;
};
type ProfileOrder = {
  id: string;
  orderNumber?: number;
  total: number;
  status: "new" | "confirmed" | "preparing" | "ready" | "delivering" | "completed" | "cancelled";
  deliveryType: DeliveryType;
  createdAt: string;
  address?: string;
  posStatus?: string | null;
  posSyncStatus?: string;
  posProgress?: PosProgress;
};
type ProfileOrderDetail = ProfileOrder & {
  subtotal: number;
  bonusPaid?: number;
  address: string;
  apartment: string;
  entrance: string;
  floor: string;
  intercom: string;
  comment: string;
  utensilsCount: number;
  noUtensils: boolean;
  kitItems?: Array<{ id: string; name: string; quantity: number }>;
  paymentMethod: "cash" | "card_on_delivery";
  externalOrderId?: string | null;
  posOrderNumber?: string | null;
  posStatus?: string | null;
  posSyncStatus?: string;
  posProgress?: PosProgress;
  items: Array<{
    productName: string;
    quantity: number;
    lineTotal: number;
    modifierSnapshots: Array<{ itemName: string; quantity: number }>;
    posStatus?: string | null;
    posReadyQuantity?: number;
    posRejectReason?: string | null;
  }>;
};
const publicOrderNumber = (order: { id: string; orderNumber?: number }) =>
  String(order.orderNumber || order.id.slice(0, 6).toUpperCase());
type ProfileData = {
  currentOrders: ProfileOrder[];
  orderHistory: ProfileOrder[];
};
type PersistedStorefrontState = {
  cart: CartLine[];
  deliveryType: DeliveryType;
  address: string;
  pickupLocationSelected: boolean;
  utensilsCount: number;
  noUtensils: boolean;
  kitAdjustments: Record<string, number>;
  deliveryLocation: DeliveryLocation | null;
};

const defaultRegions: RegionOption[] = [
  { slug: "bishkek", name: "Бишкек" },
  { slug: "osh", name: "Ош" },
  { slug: "otuz-adyr", name: "Отуз-Адыр" },
];

const STOREFRONT_STORAGE_KEY = "losos.storefront.v1";
const CITY_SELECTION_STORAGE_KEY = "losos.city-selection.v1";
const PHONE_AUTH_SESSION_STORAGE_KEY = "losos.phone-auth-session.v1";
const STOREFRONT_STORAGE_VERSION = 1;
const MAX_MODIFIER_ITEM_QUANTITY = 99;
const MAX_MODIFIER_UNITS = 500;
const STOREFRONT_API_URL = (
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "development"
    ? "http://localhost:4000/api"
    : "https://losos-production.up.railway.app/api")
).replace(/\/$/, "");
const readPhoneAuthSession = (raw: string | null): StoredPhoneAuthSession | null => {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<StoredPhoneAuthSession>;
    if (
      typeof value.phone !== "string"
      || typeof value.verificationToken !== "string"
      || value.verificationToken.length !== 64
      || typeof value.expiresAt !== "number"
      || value.expiresAt <= Date.now()
    ) {
      return null;
    }
    return value as StoredPhoneAuthSession;
  } catch {
    return null;
  }
};
const money = (value: number) => new Intl.NumberFormat(siteLocale()).format(value) + t(" сом");
const profileOrderStatuses: Record<ProfileOrder["status"], string> = {
  get new() { return t("Принят"); }, get confirmed() { return t("Подтверждён"); }, get preparing() { return t("Готовим"); }, get ready() { return t("Готов"); }, get delivering() { return t("В пути"); }, get completed() { return t("Выполнен"); }, get cancelled() { return t("Отменён"); },
};
const profileOrderDetailStatuses: Record<ProfileOrder["status"], string> = {
  get new() { return t("Заказ принят"); },
  get confirmed() { return t("Заказ подтверждён"); },
  get preparing() { return t("Готовим ваш заказ"); },
  get ready() { return t("Заказ готов"); },
  get delivering() { return t("Курьер уже в пути"); },
  get completed() { return t("Заказ выполнен"); },
  get cancelled() { return t("Заказ отменён"); },
};
const posStatusLabels: Record<string, string> = {
  get sent_to_kitchen() { return t("Заказ передан на кухню"); },
  get accepted_by_kitchen() { return t("Кухня приняла заказ"); },
  get cooking() { return t("Заказ готовится"); },
  get partially_rejected() { return t("Некоторые блюда недоступны"); },
  get ready() { return t("Заказ готов"); },
  get rejected() { return t("Кухня отклонила заказ"); },
  get cancelled() { return t("Заказ отменён"); },
};
const profileOrderDate = (value: string) => new Intl.DateTimeFormat(siteLocale(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(value));

function addressWithSingleCity(value: string, city: string) {
  const cleaned = value
    .replace(/^Кыргызстан,\s*/i, "")
    .replace(/^город\s+республиканского\s+подчинения\s*,?\s*/i, "")
    .trim();
  const escapedCity = city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const cityPrefix = `(?:г\\.\\s*)?${escapedCity}(?:\\s+город)?`;
  const addressWithoutCity = cleaned
    .replace(new RegExp(`^(?:${cityPrefix}\\s*,?\\s*)+`, "i"), "")
    .trim();

  return addressWithoutCity ? `${city}, ${addressWithoutCity}` : city;
}
const fallbackCartKitItems: FreeKitItem[] = [
  {
    id: "soy-sauce",
    name: "Соус соевый",
    image: "https://thapl-public.storage.yandexcloud.net/thapl-project172/img/CatalogItem/8a6ed9632df66e2010fc4a1eccef758c_thumb_75_1152_1152.JPEG",
    defaultQuantity: 2,
    enabled: true,
  },
  {
    id: "wasabi",
    name: "Васаби",
    image: "https://thapl-public.storage.yandexcloud.net/thapl-project172/img/CatalogItem/aa8eef7dfdda0436a337ddb4c0970125_thumb_75_1152_1152.JPEG",
    defaultQuantity: 1,
    enabled: true,
  },
  {
    id: "pickled-ginger",
    name: "Имбирь",
    image: "https://thapl-public.storage.yandexcloud.net/thapl-project172/img/CatalogItem/a71852e053134d8a7863bc1ce6a13ece_thumb_75_1152_1152.JPEG",
    defaultQuantity: 1,
    enabled: true,
  },
] as const;
const orderKitItemsForDisplay = (items?: Array<{ id: string; name: string; quantity: number }>) => (
  items ?? []
);
const cartLineKey = (productId: number, modifiers: SelectedModifier[]) => {
  const signature = modifiers
    .map((modifier) => `${modifier.groupId}:${modifier.itemId}:${modifier.quantity}:${modifier.priceScope}`)
    .sort()
    .join("|");
  return `${productId}:${signature}`;
};
const modifierCharge = (modifier: SelectedModifier, productQuantity: number) => (
  modifier.price
  * modifier.quantity
  * (modifier.priceScope === "per-product" ? productQuantity : 1)
);
const configuredProductTotal = (
  product: Product,
  quantity: number,
  modifiers: SelectedModifier[],
) => (
  product.price * quantity
  + modifiers.reduce((sum, modifier) => sum + modifierCharge(modifier, quantity), 0)
);
const cartLineTotal = (line: CartLine) => (
  configuredProductTotal(line.product, line.quantity, line.modifiers)
);
const modifierItemMaximum = (
  group: NonNullable<Product["modifierGroups"]>[number],
  item: NonNullable<Product["modifierGroups"]>[number]["items"][number],
) => Math.min(
  MAX_MODIFIER_ITEM_QUANTITY,
  Math.max(1, item.maxQuantity ?? (group.selectionType === "single" ? 1 : 20)),
);
const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === "object" && value !== null && !Array.isArray(value)
);
const boundedString = (value: unknown, maximum: number) => (
  typeof value === "string" ? value.trim().slice(0, maximum) : ""
);
const isValidDeliveryCoordinates = (value: unknown): value is [number, number] => (
  Array.isArray(value) &&
  value.length === 2 &&
  Number.isFinite(value[0]) &&
  Number.isFinite(value[1]) &&
  value[0] >= -90 &&
  value[0] <= 90 &&
  value[1] >= -180 &&
  value[1] <= 180
);
const restoreStoredDeliveryLocation = (value: unknown): DeliveryLocation | null => {
  if (!isRecord(value) || !isValidDeliveryCoordinates(value.coordinates)) return null;
  const address = boundedString(value.address, 300);
  if (!address) return null;
  return { address, coordinates: value.coordinates };
};
const restoreStoredProduct = (value: unknown): Product | null => {
  if (!isRecord(value)) return null;
  const id = value.id;
  const price = value.price;
  const slug = boundedString(value.slug, 200);
  const category = boundedString(value.category, 200);
  const name = boundedString(value.name, 200);
  const image = boundedString(value.image, 2_048);
  if (
    !Number.isInteger(id) ||
    (id as number) <= 0 ||
    !Number.isInteger(price) ||
    (price as number) < 0 ||
    (price as number) > 10_000_000 ||
    !slug ||
    !category ||
    !name ||
    !/^(?:https?:\/\/|\/)/i.test(image) ||
    value.available === false
  ) return null;

  const product: Product = {
    id: id as number,
    slug,
    category,
    name,
    price: price as number,
    image,
    available: true,
  };
  const description = boundedString(value.description, 2_000);
  if (description) product.description = description;
  if (Array.isArray(value.kitItems)) {
    product.kitItems = value.kitItems.slice(0, 20).flatMap((item) => (
      isRecord(item) && typeof item.id === "string" && /^[a-z0-9][a-z0-9_-]{0,99}$/i.test(item.id)
      && Number.isInteger(item.quantity) && (item.quantity as number) > 0 && (item.quantity as number) <= 20
        ? [{ id: item.id, quantity: item.quantity as number }] : []
    ));
  }
  if (value.isNew === true) product.isNew = true;
  if (["wasabi", "popcorn", "batat", "cheese-sticks", "crab-salmon"].includes(String(value.referenceCard))) {
    product.referenceCard = value.referenceCard as NonNullable<Product["referenceCard"]>;
  }
  if (["popcorn", "wasabi"].includes(String(value.referenceDetail))) {
    product.referenceDetail = value.referenceDetail as NonNullable<Product["referenceDetail"]>;
  }
  return product;
};
const restoreStoredModifiers = (value: unknown): SelectedModifier[] | null => {
  if (!Array.isArray(value) || value.length > 24) return null;
  const restored: SelectedModifier[] = [];
  const uniqueIds = new Set<string>();
  let totalQuantity = 0;
  for (const candidate of value) {
    if (!isRecord(candidate)) return null;
    const groupId = boundedString(candidate.groupId, 120);
    const groupTitle = boundedString(candidate.groupTitle, 200);
    const itemId = boundedString(candidate.itemId, 120);
    const itemName = boundedString(candidate.itemName, 200);
    const price = candidate.price;
    const quantity = candidate.quantity === undefined ? 1 : candidate.quantity;
    const priceScope = candidate.priceScope === "per-line" ? "per-line" : "per-product";
    const identity = `${groupId}:${itemId}`;
    if (
      !groupId ||
      !groupTitle ||
      !itemId ||
      !itemName ||
      !Number.isInteger(price) ||
      (price as number) < 0 ||
      (price as number) > 1_000_000 ||
      !Number.isInteger(quantity) ||
      (quantity as number) < 1 ||
      (quantity as number) > MAX_MODIFIER_ITEM_QUANTITY ||
      uniqueIds.has(identity)
    ) return null;
    totalQuantity += quantity as number;
    if (totalQuantity > MAX_MODIFIER_UNITS) return null;
    uniqueIds.add(identity);
    restored.push({
      groupId,
      groupTitle,
      itemId,
      itemName,
      price: price as number,
      quantity: quantity as number,
      priceScope,
    });
  }
  return restored;
};
const parseStoredStorefrontState = (
  rawValue: string | null,
  regionSlug: string,
): PersistedStorefrontState | null => {
  if (!rawValue || rawValue.length > 250_000) return null;
  try {
    const value: unknown = JSON.parse(rawValue);
    if (
      !isRecord(value) ||
      value.version !== STOREFRONT_STORAGE_VERSION ||
      value.regionSlug !== regionSlug ||
      !Array.isArray(value.cart)
    ) return null;

    const cart: CartLine[] = [];
    for (const candidate of value.cart.slice(0, 100)) {
      if (!isRecord(candidate)) continue;
      const product = restoreStoredProduct(candidate.product);
      const modifiers = restoreStoredModifiers(candidate.modifiers);
      const quantity = candidate.quantity;
      if (
        !product ||
        !modifiers ||
        !Number.isInteger(quantity) ||
        (quantity as number) < 1 ||
        (quantity as number) > 20
      ) continue;
      const key = cartLineKey(product.id, modifiers);
      const unitPrice = product.price + modifiers.reduce(
        (sum, modifier) => sum + (
          modifier.priceScope === "per-product"
            ? modifier.price * modifier.quantity
            : 0
        ),
        0,
      );
      if (
        unitPrice > 10_000_000
        || configuredProductTotal(product, quantity as number, modifiers) > 100_000_000
      ) continue;
      const existing = cart.find((line) => line.key === key);
      if (existing) {
        existing.quantity = Math.min(20, existing.quantity + (quantity as number));
      } else {
        cart.push({ key, product, quantity: quantity as number, unitPrice, modifiers });
      }
    }

    const address = boundedString(value.address, 300);
    const deliveryType: DeliveryType = value.deliveryType === "pickup" ? "pickup" : "delivery";
    const utensilsCount = Number.isInteger(value.utensilsCount)
      ? Math.min(20, Math.max(0, value.utensilsCount as number))
      : 1;
    // Ignore legacy, unconditional region quantities while preserving the cart.
    const kitAdjustments: Record<string, number> = {};
    if (isRecord(value.kitAdjustments)) {
      for (const [id, quantity] of Object.entries(value.kitAdjustments).slice(0, 20)) {
        if (/^[a-z0-9][a-z0-9_-]{0,99}$/i.test(id) && Number.isInteger(quantity)) {
          kitAdjustments[id] = Math.min(0, Math.max(-40_000, quantity as number));
        }
      }
    }
    const restoredDeliveryLocation = deliveryType === "delivery"
      ? restoreStoredDeliveryLocation(value.deliveryLocation)
      : null;
    return {
      cart,
      deliveryType,
      address,
      pickupLocationSelected: Boolean(address && deliveryType === "pickup" && value.pickupLocationSelected === true),
      utensilsCount,
      noUtensils: value.noUtensils === true,
      kitAdjustments,
      deliveryLocation: restoredDeliveryLocation?.address === address ? restoredDeliveryLocation : null,
    };
  } catch {
    return null;
  }
};
const normalizePhone = (value: string) => {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("996")) return `+${digits.slice(0, 12)}`;
  if (digits.startsWith("7")) return `+${digits.slice(0, 11)}`;
  if (digits.startsWith("8") && digits.length === 11) return `+7${digits.slice(1)}`;
  return trimmed;
};

const deliveryTimePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const deliveryTimeMinutes = (value: string, fallback: string) => {
  const source = deliveryTimePattern.test(value) ? value : fallback;
  const [hours, minutes] = source.split(":").map(Number);
  return hours * 60 + minutes;
};
const allDeliveryWeekdays = [0, 1, 2, 3, 4, 5, 6];
const deliveryWeekdayLabels = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const deliveryWeekdayOpenLabels = ["в воскресенье", "в понедельник", "во вторник", "в среду", "в четверг", "в пятницу", "в субботу"];
const normalizedDeliveryDays = (value: number[] | undefined) => {
  if (!Array.isArray(value)) return allDeliveryWeekdays;
  return [...new Set(value.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))];
};
const deliveryDaysLabel = (days: number[]) => days.length === 7
  ? t("Ежедневно, без выходных")
  : days.length ? days.map((day) => t(deliveryWeekdayLabels[day])).join(", ") : t("Нет рабочих дней");
const bishkekWeekday = (timestamp: number) => {
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Bishkek", weekday: "short" }).format(new Date(timestamp));
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday);
};
const getDeliveryAvailability = (
  openTime: string,
  closeTime: string,
  is24Hours: boolean,
  workingDays: number[],
  timestamp: number,
) => {
  if (!timestamp) return { isOpen: true, opensLabel: t("Откроемся в {0}", { "0": openTime }) };
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bishkek",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(timestamp));
  const currentMinutes = (
    Number(parts.find((part) => part.type === "hour")?.value ?? 0) * 60
    + Number(parts.find((part) => part.type === "minute")?.value ?? 0)
  );
  const opensAt = deliveryTimeMinutes(openTime, "11:30");
  const closesAt = deliveryTimeMinutes(closeTime, "22:30");
  const days = new Set(workingDays);
  const today = bishkekWeekday(timestamp);
  const yesterday = (today + 6) % 7;
  const isOpen = is24Hours
    ? days.has(today)
    : opensAt === closesAt
      ? days.has(today)
      : opensAt < closesAt
        ? days.has(today) && currentMinutes >= opensAt && currentMinutes < closesAt
        : currentMinutes >= opensAt ? days.has(today) : currentMinutes < closesAt && days.has(yesterday);
  if (isOpen) return { isOpen: true, opensLabel: t("Кухня открыта") };
  const nextOpenTime = is24Hours ? "00:00" : openTime;
  for (let offset = 0; offset <= 7; offset += 1) {
    const candidateDay = (today + offset) % 7;
    if (!days.has(candidateDay)) continue;
    if (offset === 0 && !is24Hours && currentMinutes >= opensAt) continue;
    const dayLabel = offset === 0
      ? t("сегодня")
      : offset === 1 ? t("завтра") : t(deliveryWeekdayOpenLabels[candidateDay]);
    return { isOpen: false, opensLabel: t("Откроемся {0} в {1}", { "0": dayLabel, "1": nextOpenTime }) };
  }
  return { isOpen: false, opensLabel: t("Кухня временно закрыта") };
};

const writeOverlayQuery = (name: "product" | "storyInspect", value: string | null, mode: "push" | "replace") => {
  const url = new URL(window.location.href);
  const other = name === "product" ? "storyInspect" : "product";
  url.searchParams.delete(other);
  if (value) url.searchParams.set(name, value);
  else url.searchParams.delete(name);
  const state = { ...(window.history.state || {}), storefrontOverlay: value ? name : null };
  window.history[`${mode}State`](state, "", url);
};

type StoryGroup = {
  title: string;
  kind: "student" | "telegram" | "pleasure" | "kids" | "sticks" | "cats";
  pages: Array<{ src: string }>;
  cta?: string;
  ctaUrl?: string;
};

const defaultStoryGroups: StoryGroup[] = [
  {
    title: "Скидка студентам",
    kind: "student",
    cta: "Заполнить форму",
    pages: [{ src: "https://storage.yandexcloud.net/thapl-public/thapl-project172/img/shared/b92972a55683d636714fea75d11469ce_resize_in_box_2048_2048.png" }],
  },
  {
    title: "Telegram: промокоды и мемы",
    kind: "telegram",
    cta: "Подарки в студию!",
    ctaUrl: "/support",
    pages: [{ src: "/reference-telegram-story.png" }],
  },
  {
    title: "Накта суши — удовольствие есть",
    kind: "pleasure",
    pages: [{ src: "https://storage.yandexcloud.net/thapl-public/thapl-project172/img/shared/19fb66365769d651613e33c969235601_resize_in_box_2048_2048.jpg" }],
  },
  {
    title: "Всё вкусное — детям!",
    kind: "kids",
    cta: "Кавабанга!",
    pages: [{ src: "https://storage.yandexcloud.net/thapl-public/thapl-project172/img/shared/2720f66e5f628289ea1c761222a24eb4_resize_in_box_2048_2048.jpg" }],
  },
  {
    title: "Мноооооого палочки?",
    kind: "sticks",
    cta: "Хорошо",
    pages: [{ src: "https://storage.yandexcloud.net/thapl-public/thapl-project172/img/shared/1ebd0558c6daa570f029071ce7bb1648_resize_in_box_2048_2048.jpg" }],
  },
  {
    title: "Помогаем котикам вместе",
    kind: "cats",
    cta: "Мяу!",
    pages: [{ src: "https://storage.yandexcloud.net/thapl-public/thapl-project172/img/shared/7c7596a0dba0e9fff9f96d6e65df547d_resize_in_box_2048_2048.jpg" }],
  },
];
const promotionsToStories = (promotions: Promotion[]): StoryGroup[] => promotions.map((promotion) => ({
  title: promotion.title,
  kind: "pleasure",
  pages: [{ src: promotion.image }],
  cta: promotion.cta || undefined,
  ctaUrl: promotion.ctaUrl || undefined,
}));

function ProductArt({ product, mode, loading, fetchPriority }: { product: Product; mode: "card" | "detail" | "related" | "cart"; loading?: "lazy" | "eager"; fetchPriority?: "high" | "auto" }) {
  if (mode === "detail") {
    return <img src={product.image} alt={t(product.name)} loading="eager" fetchPriority="high" />;
  }
  if (mode === "related") {
    return <img src={product.image} alt={t(product.name)} loading="lazy" />;
  }
  if (mode === "cart") {
    return <img src={product.image} alt={t(product.name)} loading="lazy" />;
  }
  return <img src={product.image} alt={t(product.name)} loading={loading} fetchPriority={fetchPriority} />;
}

export function Storefront({ categorySlug }: { categorySlug?: string }) {
  return <Suspense fallback={null}><StorefrontContent categorySlug={categorySlug} /></Suspense>;
}

function StorefrontContent({ categorySlug }: { categorySlug?: string }) {
  const language = useSiteLanguage();
  useInitializeSiteLanguage();
  useEffect(() => { const previous = document.documentElement.lang; document.documentElement.lang = language; return () => { document.documentElement.lang = previous; }; }, [language]);
  const searchParams = useSearchParams();
  // The region is unknown until the URL, the stored choice or the API resolves it; nothing is guessed.
  const urlRegion = searchParams.get("region")?.trim() || "";
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [regionSlug, setRegionSlug] = useState(urlRegion);
  const [regionOptions, setRegionOptions] = useState<RegionOption[]>([]);
  const [siteContactsSnapshot, setSiteContactsSnapshot] = useState<{ region: string; contacts: SiteContacts } | null>(null);
  const [regionsLoaded, setRegionsLoaded] = useState(false);
  const canChooseCity = regionsLoaded && regionOptions.length > 1;
  const [selectedPickupLocationId, setSelectedPickupLocationId] = useState<number | null>(null);
  const selectedRegion = regionOptions.find((option) => option.slug === regionSlug);
  const city = useMemo(() => regionOptions.find((option) => option.slug === regionSlug)?.name ?? "", [regionOptions, regionSlug]);
  const pickupLocations = useMemo<PickupLocationOption[]>(() => {
    const current = (selectedRegion?.pickupLocations || [])
      .filter((location) => location.enabled !== false && location.address?.trim())
      .sort((left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0));
    if (current.length > 0) return current;
    if (!selectedRegion?.pickupAddress?.trim()) return [];
    return [{
      id: -1,
      title: "Кухня",
      address: selectedRegion.pickupAddress,
      workingHours: selectedRegion.pickupWorkingHours,
      yandexUrl: selectedRegion.pickupYandexUrl,
      enabled: true,
      sortOrder: 0,
    }];
  }, [selectedRegion]);
  const selectedPickupLocation = pickupLocations.find((location) => location.id === selectedPickupLocationId)
    || pickupLocations[0];
  const pickupAddress = selectedPickupLocation?.address || t("Выберите доступную кухню");
  const deliveryOpenTime = selectedRegion?.deliveryOpenTime || "11:30";
  const deliveryCloseTime = selectedRegion?.deliveryCloseTime || "22:30";
  const deliveryIs24Hours = selectedRegion?.deliveryIs24Hours === true;
  const deliveryWorkingDays = normalizedDeliveryDays(selectedRegion?.deliveryWorkingDays);
  const deliveryScheduleLabel = deliveryDaysLabel(deliveryWorkingDays);
  const deliveryHoursLabel = deliveryIs24Hours ? t("Круглосуточно") : `${deliveryOpenTime} – ${deliveryCloseTime}`;
  const freeDeliveryThreshold = Math.max(0, selectedRegion?.freeDeliveryThreshold ?? 4900);
  const deliveryFee = Math.max(0, selectedRegion?.deliveryFee ?? 99);
  const estimatedDeliveryMinutes = Math.max(1, selectedRegion?.estimatedDeliveryMinutes ?? 50);
  const minimumOrderAmount = Math.max(0, selectedRegion?.minimumOrderAmount ?? 900);
  const maximumOrderAmount = Math.max(minimumOrderAmount, selectedRegion?.maximumOrderAmount ?? 30000);
  const pickupYandexUrl = selectedPickupLocation?.yandexUrl || `https://yandex.ru/maps/?text=${encodeURIComponent(pickupAddress)}`;
  const siteContacts = siteContactsSnapshot?.region === regionSlug ? siteContactsSnapshot.contacts : DEFAULT_SITE_CONTACTS;
  const footerPhone = siteContacts.phone;
  const supportHref = selectedRegion?.supportUrl?.trim()
    || contactPhoneHref(footerPhone);
  const footerEmail = siteContacts.email;
  const footerCompanyName = `Накта суши © ${new Date().getFullYear()}`;
  const [cityOpen, setCityOpen] = useState(false);
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [addressCityOpen, setAddressCityOpen] = useState(false);
  const [selected, setSelected] = useState<Product | null>(null);
  const [compositionOpen, setCompositionOpen] = useState(false);
  const [compositionView, setCompositionView] = useState<"composition" | "equipment">("composition");
  const [addressOpen, setAddressOpen] = useState(false);
  const [address, setAddress] = useState("");
  const [draftAddress, setDraftAddress] = useState("");
  const [deliveryLocation, setDeliveryLocation] = useState<DeliveryLocation | null>(null);
  const [addressSearchRequest, setAddressSearchRequest] = useState(0);
  const [deliveryType, setDeliveryType] = useState<DeliveryType>("delivery");
  const [pickupLocationSelected, setPickupLocationSelected] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartKitOpen, setCartKitOpen] = useState(false);
  const [deliveryInfoOpen, setDeliveryInfoOpen] = useState(false);
  const [phoneAuthOpen, setPhoneAuthOpen] = useState(false);
  const [phoneAuthPurpose, setPhoneAuthPurpose] = useState<"checkout" | "profile" | "cashback">("checkout");
  const [cashbackView, setCashbackView] = useState<CashbackView | null>(null);
  const [pendingCashbackView, setPendingCashbackView] = useState<CashbackView | null>(null);
  const [referralCodeSuggestion, setReferralCodeSuggestion] = useState("");
  const [referralCodeNotice, setReferralCodeNotice] = useState("");
  const [useBonuses, setUseBonuses] = useState(false);
  const [profileData, setProfileData] = useState<ProfileData | null>(null);
  const [profileLoadError, setProfileLoadError] = useState("");
  const [selectedProfileOrder, setSelectedProfileOrder] = useState<ProfileOrder | null>(null);
  const [profileOrderDetail, setProfileOrderDetail] = useState<ProfileOrderDetail | null>(null);
  const [profileOrderDetailLoading, setProfileOrderDetailLoading] = useState(false);
  const [profileOrderDetailError, setProfileOrderDetailError] = useState("");
  const [cancelOrderOpen, setCancelOrderOpen] = useState(false);
  const [cancelOrderBusy, setCancelOrderBusy] = useState(false);
  const [cancelOrderError, setCancelOrderError] = useState("");
  const [profileRefreshIndex, setProfileRefreshIndex] = useState(0);
  const selectedProfileOrderId = selectedProfileOrder?.id;
  const [profileSection, setProfileSection] = useState<"menu" | "orders" | "settings">("menu");
  const [profileOrderTab, setProfileOrderTab] = useState<"active" | "history">("active");
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoSlide, setPromoSlide] = useState(0);
  const [promoPage, setPromoPage] = useState(0);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [pendingCartLine, setPendingCartLine] = useState<PendingCartLine | null>(null);
  const [utensilsCount, setUtensilsCount] = useState(1);
  const [noUtensils, setNoUtensils] = useState(false);
  const [kitAdjustments, setKitAdjustments] = useState<Record<string, number>>({});
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [resumeCheckoutAfterAddress, setResumeCheckoutAfterAddress] = useState(false);
  const [checkoutForm, setCheckoutForm] = useState<CheckoutForm>({
    customerName: "",
    phone: "",
    apartment: "",
    entrance: "",
    floor: "",
    intercom: "",
    comment: "",
    paymentMethod: "cash",
  });
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [checkoutIdempotencyKey, setCheckoutIdempotencyKey] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [phoneCodeRequested, setPhoneCodeRequested] = useState(false);
  const [phoneVerificationToken, setPhoneVerificationToken] = useState("");
  const [verifiedPhone, setVerifiedPhone] = useState("");
  const [phoneAuthBusy, setPhoneAuthBusy] = useState(false);
  const [phoneAuthMessage, setPhoneAuthMessage] = useState("");
  const [phoneCodeRetryAfter, setPhoneCodeRetryAfter] = useState(0);
  const [phoneAuthMethod, setPhoneAuthMethod] = useState<PhoneAuthMethod>("choose");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [placedOrder, setPlacedOrder] = useState<PlacedOrder | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [modalQuantity, setModalQuantity] = useState(1);
  const [modifierSelections, setModifierSelections] = useState<ModifierSelections>({});
  const [catalogSnapshot, setCatalogSnapshot] = useState<{ region: string; categories: Category[]; error: string } | null>(null);
  const catalogCategories = useMemo(() => catalogSnapshot?.region === regionSlug ? catalogSnapshot.categories : [], [catalogSnapshot, regionSlug]);
  const catalogLoading = catalogSnapshot?.region !== regionSlug;
  // A stored region can be stale; its failed menu request must not flash an error before the region list corrects it.
  const catalogError = regionsLoaded && catalogSnapshot?.region === regionSlug ? catalogSnapshot.error : "";
  const kitRegion = selectedRegion?.menuSourceRegionSlug
    ? regionOptions.find((option) => option.slug === selectedRegion.menuSourceRegionSlug) ?? selectedRegion
    : selectedRegion;
  const kitCatalog = useMemo(() => (
    (selectedRegion?.kitCatalog ?? kitRegion?.freeKitItems ?? fallbackCartKitItems)
      .filter((item) => item.enabled !== false)
      .map((item) => ({ ...item, image: item.image || "" }))
  ), [selectedRegion, kitRegion]);
  const cartKitItems = useMemo(() => aggregateProductKitItems(
    cart.map((line) => ({ quantity: line.quantity, kitItems: line.product.kitItems })), kitCatalog,
  ), [cart, kitCatalog]);
  const selectedKitItems = useMemo(() => selected
    ? aggregateProductKitItems([{ quantity: 1, kitItems: selected.kitItems }], kitCatalog) : [],
  [selected, kitCatalog]);
  const toppingProducts = useMemo(() => {
    const allProducts = catalogCategories.flatMap((category) => category.products);
    if (selectedRegion?.toppingProductIds != null) {
      const byId = new Map(allProducts.map((product) => [product.id, product]));
      return selectedRegion.toppingProductIds
        .map((id) => byId.get(id))
        .filter((product): product is Product => product !== undefined && product.available !== false);
    }
    return catalogCategories
      .filter((category) => /топпинг|соус|добав|васаби|имбир/i.test(`${category.slug} ${category.title}`))
      .flatMap((category) => category.products)
      .filter((product) => product.available !== false);
  }, [catalogCategories, selectedRegion]);
  const [storyGroups, setStoryGroups] = useState<StoryGroup[]>([]);
  const [regionalPromotions, setRegionalPromotions] = useState<Promotion[] | null>(null);
  const [activeCategory, setActiveCategory] = useState(categorySlug || "");
  const [storageHydrated, setStorageHydrated] = useState(false);
  const [scheduleTimestamp, setScheduleTimestamp] = useState(0);
  const categoryNavRef = useRef<HTMLElement>(null);
  const promoRowRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const citySelectRef = useRef<HTMLDivElement>(null);
  const deliveryAvailability = getDeliveryAvailability(
    deliveryOpenTime,
    deliveryCloseTime,
    deliveryIs24Hours,
    deliveryWorkingDays,
    // Until the real region schedule arrives, the built-in defaults must not flash a "closed" state.
    regionsLoaded ? scheduleTimestamp : 0,
  );
  const orderingClosed = !deliveryAvailability.isOpen;
  const hasProfileSession = Boolean(verifiedPhone && phoneVerificationToken);
  const profileLoading = Boolean(hasProfileSession && !profileData && !profileLoadError);
  const cancellableProfileOrder = profileOrderDetail ?? selectedProfileOrder;
  const canCancelSelectedProfileOrder = cancellableProfileOrder?.status === "new"
    && !["submitting", "synced"].includes(cancellableProfileOrder.posSyncStatus || "");
  const clearProfileSession = useCallback((message = "") => {
    setPhoneVerificationToken("");
    setVerifiedPhone("");
    setProfileData(null);
    setProfileLoadError("");
    setSelectedProfileOrder(null);
    setProfileOrderDetail(null);
    setProfileOrderDetailError("");
    setCancelOrderOpen(false);
    setCancelOrderBusy(false);
    setCancelOrderError("");
    if (message) setPhoneAuthMessage(message);
    try {
      window.localStorage.removeItem(PHONE_AUTH_SESSION_STORAGE_KEY);
    } catch {
      // The in-memory session is already cleared.
    }
  }, [
    setPhoneAuthMessage,
    setPhoneVerificationToken,
    setProfileData,
    setProfileLoadError,
    setProfileOrderDetail,
    setProfileOrderDetailError,
    setCancelOrderBusy,
    setCancelOrderError,
    setCancelOrderOpen,
    setSelectedProfileOrder,
    setVerifiedPhone,
  ]);
  const openSearch = () => {
    const nav = categoryNavRef.current;
    if (nav) nav.scrollLeft = 0;
    setSearchOpen(true);
  };

  const chooseCity = useCallback((option: RegionOption, automatic = false) => {
    const regionChanged = option.slug !== regionSlug;
    const url = new URL(window.location.href);
    url.searchParams.set("region", option.slug);
    window.history.replaceState(window.history.state, "", url);
    try {
      window.localStorage.setItem(CITY_SELECTION_STORAGE_KEY, option.slug);
    } catch {
      // The city choice will still apply for the current visit.
    }
    if (regionChanged) {
      setCatalogSnapshot(null);
      setStoryGroups([]);
      setRegionalPromotions(null);
      setAddress("");
      setDeliveryLocation(null);
      setCart([]);
      setKitAdjustments({});
      setPendingCartLine(null);
      setUtensilsCount(1);
      setNoUtensils(false);
      setPickupLocationSelected(false);
      setSelectedPickupLocationId(null);
    }
    setRegionSlug(option.slug);
    setCityOpen(false);
    setCityPickerOpen(false);
    setAddressCityOpen(false);
    // Resolving the current city must not close sign-in opened during loading.
    if (!automatic || regionChanged) {
      setCheckoutOpen(false);
      setPhoneAuthOpen(false);
      setCartKitOpen(false);
      setDeliveryInfoOpen(false);
      setPlacedOrder(null);
      setSelected(null);
    }
  }, [regionSlug, setKitAdjustments, setUtensilsCount, setNoUtensils, setCheckoutOpen, setPhoneAuthOpen, setCartKitOpen, setPlacedOrder]);

  useEffect(() => {
    const controller = new AbortController();
    const readStoredRegion = () => {
      try {
        const selected = window.localStorage.getItem(CITY_SELECTION_STORAGE_KEY);
        if (selected) return selected;
        const saved: unknown = JSON.parse(window.localStorage.getItem(STOREFRONT_STORAGE_KEY) || "null");
        return isRecord(saved) && typeof saved.regionSlug === "string" ? saved.regionSlug : "";
      } catch {
        return "";
      }
    };
    const storedRegion = urlRegion ? "" : readStoredRegion();
    // Start loading the remembered city's menu in parallel with the region list.
    if (storedRegion) queueMicrotask(() => { if (!controller.signal.aborted) setRegionSlug((current) => current || storedRegion); });

    fetch(`${STOREFRONT_API_URL}/regions`, { signal: controller.signal, cache: "no-store" })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("Regions request failed")))
      .then((data: RegionOption[]) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(data)) throw new Error("Regions response is invalid");
        const available = data.filter((region, index) => region.enabled !== false && data.findIndex(item => item.slug === region.slug) === index);
        if (available.length === 0) throw new Error("No regions are available");
        setRegionOptions(available);
        setRegionSlug((current) => (
          available.find((region) => region.slug === current)
          || available.find((region) => region.slug === storedRegion)
          || available[0]
        ).slug);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setRegionSlug((current) => current || storedRegion || defaultRegions[0].slug);
      })
      .finally(() => { if (!controller.signal.aborted) setRegionsLoaded(true); });

    return () => controller.abort();
  }, [urlRegion]);

  useEffect(() => {
    if (!regionSlug) return;
    const controller = new AbortController();
    const baseUrl = STOREFRONT_API_URL;

    let catalogRequestPending = false;
    let catalogRefreshQueued = false;
    const loadCategories = () => {
      if (controller.signal.aborted) return Promise.resolve();
      if (catalogRequestPending) {
        catalogRefreshQueued = true;
        return Promise.resolve();
      }
      catalogRequestPending = true;
      return fetch(`${baseUrl}/categories?region=${encodeURIComponent(regionSlug)}`, { signal: controller.signal, cache: "no-store" })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("Catalog request failed")))
      .then((data: Array<Category & { products: Product[] }>) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(data)) throw new Error("Catalog response is invalid");
        const nextCategories = data.map((category) => ({
          slug: category.slug,
          title: category.title,
          image: typeof category.image === "string" ? category.image : "",
          imageHidden: category.imageHidden === true,
          products: category.products.map((product) => ({ ...product, category: category.slug })),
        }));
        setCatalogSnapshot({ region: regionSlug, categories: nextCategories, error: "" });
        const productsById = new Map(nextCategories.flatMap((category) => category.products).map((product) => [product.id, product]));
        setCart((current) => current.flatMap((line) => {
          const product = productsById.get(line.product.id);
          return product?.available === false || !product ? [] : [{ ...line, product }];
        }));
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setCatalogSnapshot((current) => ({
          region: regionSlug,
          categories: current?.region === regionSlug ? current.categories : [],
          error: t("Не удалось обновить меню. Проверьте подключение и попробуйте ещё раз."),
        }));
      })
      .finally(() => {
        catalogRequestPending = false;
        if (catalogRefreshQueued && !controller.signal.aborted) {
          catalogRefreshQueued = false;
          void loadCategories();
        }
      });
    };
    void loadCategories();
    const refreshCatalog = () => {
      if (document.visibilityState === "visible") void loadCategories();
    };
    const onCatalogStorage = (event: StorageEvent) => {
      if (event.key === CATALOG_UPDATE_STORAGE_KEY) refreshCatalog();
    };
    const catalogTimer = window.setInterval(refreshCatalog, 45_000);
    window.addEventListener("focus", refreshCatalog);
    window.addEventListener(CATALOG_UPDATED_EVENT, refreshCatalog);
    window.addEventListener("storage", onCatalogStorage);
    document.addEventListener("visibilitychange", refreshCatalog);

    fetch(`${baseUrl}/promotions?region=${regionSlug}`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("Promotions request failed")))
      .then((data: Promotion[]) => {
        if (!Array.isArray(data)) throw new Error("Promotions response is invalid");
        setRegionalPromotions(data);
        setStoryGroups(promotionsToStories(data));
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setRegionalPromotions([]);
        setStoryGroups([]);
      });

    return () => {
      window.clearInterval(catalogTimer);
      window.removeEventListener("focus", refreshCatalog);
      window.removeEventListener(CATALOG_UPDATED_EVENT, refreshCatalog);
      window.removeEventListener("storage", onCatalogStorage);
      document.removeEventListener("visibilitychange", refreshCatalog);
      controller.abort();
    };
  }, [regionSlug]);

  useEffect(() => {
    if (!regionSlug) return;
    const controller = new AbortController();
    let latestRequest = 0;
    const refresh = async () => {
      if (document.visibilityState === "hidden") return;
      const requestId = ++latestRequest;
      try {
        const response = await fetch(`${STOREFRONT_API_URL}/site-settings?region=${encodeURIComponent(regionSlug)}`, { cache: "no-store", signal: controller.signal });
        const contacts = response.ok ? readSiteContacts(await response.json()) : null;
        if (contacts && !controller.signal.aborted && requestId === latestRequest) setSiteContactsSnapshot({ region: regionSlug, contacts });
      } catch { /* Keep the last available contacts. */ }
    };
    const onStorage = (event: StorageEvent) => { if (event.key === CATALOG_UPDATE_STORAGE_KEY) void refresh(); };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 45_000);
    window.addEventListener("focus", refresh);
    window.addEventListener(CATALOG_UPDATED_EVENT, refresh);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener("focus", refresh); window.removeEventListener(CATALOG_UPDATED_EVENT, refresh); window.removeEventListener("storage", onStorage); document.removeEventListener("visibilitychange", refresh); };
  }, [regionSlug]);

  useEffect(() => {
    const updateSchedule = () => setScheduleTimestamp(Date.now());
    updateSchedule();
    const timer = window.setInterval(updateSchedule, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!verifiedPhone || !phoneVerificationToken) {
      return;
    }
    const controller = new AbortController();
    void fetch(`${STOREFRONT_API_URL}/auth/profile?phone=${encodeURIComponent(verifiedPhone)}`, {
      headers: { Authorization: `Bearer ${phoneVerificationToken}` },
      signal: controller.signal,
    })
      .then((response) => {
        if (response.status === 401) {
          controller.abort();
          clearProfileSession(t("Сессия истекла. Войдите в профиль ещё раз."));
        }
        return response.ok ? response.json() : Promise.reject(new Error("Profile request failed"));
      })
      .then((data: ProfileData) => {
        if (controller.signal.aborted) return;
        setProfileData(data);
        setProfileLoadError("");
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setProfileLoadError(t("Не удалось обновить данные профиля. Проверьте подключение и попробуйте ещё раз."));
        }
      });
    return () => controller.abort();
  }, [clearProfileSession, phoneVerificationToken, profileRefreshIndex, verifiedPhone]);

  useEffect(() => {
    if (
      !verifiedPhone
      || !phoneVerificationToken
      || (!menuOpen && !selectedProfileOrder && !profileData?.currentOrders.length)
    ) return;
    const timer = window.setInterval(
      () => setProfileRefreshIndex((current) => current + 1),
      7_500,
    );
    return () => window.clearInterval(timer);
  }, [menuOpen, phoneVerificationToken, profileData?.currentOrders.length, selectedProfileOrder, verifiedPhone]);

  useEffect(() => {
    if (!selectedProfileOrderId || !verifiedPhone || !phoneVerificationToken) return;
    const controller = new AbortController();
    void fetch(`${STOREFRONT_API_URL}/auth/orders/${encodeURIComponent(selectedProfileOrderId)}?phone=${encodeURIComponent(verifiedPhone)}`, {
      headers: { Authorization: `Bearer ${phoneVerificationToken}` },
      signal: controller.signal,
    })
      .then((response) => {
        if (response.status === 401) {
          clearProfileSession(t("Сессия истекла. Войдите в профиль ещё раз."));
        }
        return response.ok ? response.json() : Promise.reject(new Error("Order details request failed"));
      })
      .then((data: ProfileOrderDetail) => {
        if (controller.signal.aborted) return;
        setProfileOrderDetail(data);
        setProfileOrderDetailError("");
      })
      .catch(() => { if (!controller.signal.aborted) setProfileOrderDetailError(t("Не удалось загрузить детали заказа. Попробуйте ещё раз.")); })
      .finally(() => { if (!controller.signal.aborted) setProfileOrderDetailLoading(false); });
    return () => controller.abort();
  }, [clearProfileSession, phoneVerificationToken, profileRefreshIndex, selectedProfileOrderId, verifiedPhone]);

  useEffect(() => {
    // Restore the saved cart once, as soon as the visit's region is known.
    if (!regionSlug || storageHydrated) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const restored = parseStoredStorefrontState(
          window.localStorage.getItem(STOREFRONT_STORAGE_KEY),
          regionSlug,
        );
        if (restored) {
          setCart(restored.cart);
          setDeliveryType(restored.deliveryType);
          setAddress(restored.address);
          setDraftAddress(restored.deliveryType === "delivery" ? restored.address : "");
          setPickupLocationSelected(restored.pickupLocationSelected);
          setUtensilsCount(restored.utensilsCount);
          setNoUtensils(restored.noUtensils);
          setKitAdjustments(restored.kitAdjustments);
          setDeliveryLocation(restored.deliveryLocation);
        }
      } catch {
        // Storage can be unavailable in private or restricted browser contexts.
      } finally {
        if (!cancelled) setStorageHydrated(true);
      }
    });
    return () => { cancelled = true; };
  }, [regionSlug, storageHydrated]);

  useEffect(() => {
    let cancelled = false;
    const checkStoredCity = () => {
      if (cancelled) return;
      if (!canChooseCity) { setCityPickerOpen(false); return; }
      try {
        const selectedCity = window.localStorage.getItem(CITY_SELECTION_STORAGE_KEY);
        setCityPickerOpen(!regionOptions.some((item) => item.slug === selectedCity));
      } catch {
        setCityPickerOpen(true);
      }
    };
    queueMicrotask(checkStoredCity);
    return () => { cancelled = true; };
  }, [canChooseCity, regionOptions]);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const session = readPhoneAuthSession(
          window.localStorage.getItem(PHONE_AUTH_SESSION_STORAGE_KEY),
        );
        if (session) {
          setPhoneVerificationToken(session.verificationToken);
          setVerifiedPhone(session.phone);
          setCheckoutForm((current) => ({ ...current, phone: session.phone }));
          return;
        }
        window.localStorage.removeItem(PHONE_AUTH_SESSION_STORAGE_KEY);
      } catch {
        // Authentication still works for the current visit when storage is unavailable.
      }
    });
  }, []);

  useEffect(() => {
    if (!storageHydrated) return;
    try {
      window.localStorage.setItem(STOREFRONT_STORAGE_KEY, JSON.stringify({
        version: STOREFRONT_STORAGE_VERSION,
        regionSlug,
        deliveryType,
        address: boundedString(address, 300),
        pickupLocationSelected,
        utensilsCount: Math.min(20, Math.max(0, utensilsCount)),
        noUtensils,
        kitAdjustments,
        deliveryLocation: (
          deliveryType === "delivery" &&
          deliveryLocation?.address === address &&
          isValidDeliveryCoordinates(deliveryLocation.coordinates)
        ) ? {
          address: boundedString(deliveryLocation.address, 300),
          coordinates: deliveryLocation.coordinates,
        } : null,
        cart: cart
          .filter((line) => line.product.available !== false)
          .slice(0, 100)
          .map((line) => ({
            product: {
              id: line.product.id,
              slug: line.product.slug,
              category: line.product.category,
              name: line.product.name,
              price: line.product.price,
              image: line.product.image,
              description: line.product.description,
              kitItems: line.product.kitItems,
              isNew: line.product.isNew,
              referenceCard: line.product.referenceCard,
              referenceDetail: line.product.referenceDetail,
              available: line.product.available,
            },
            quantity: Math.min(20, Math.max(1, line.quantity)),
            modifiers: line.modifiers,
          })),
      }));
    } catch {
      // A full quota or disabled storage must not break ordering in-memory.
    }
  }, [
    address,
    cart,
    deliveryLocation,
    deliveryType,
    noUtensils,
    kitAdjustments,
    pickupLocationSelected,
    regionSlug,
    storageHydrated,
    utensilsCount,
  ]);

  useEffect(() => {
    if (!cityOpen) return;
    const closeCityMenu = (event: PointerEvent) => {
      if (!citySelectRef.current?.contains(event.target as Node)) setCityOpen(false);
    };
    document.addEventListener("pointerdown", closeCityMenu);
    return () => document.removeEventListener("pointerdown", closeCityMenu);
  }, [cityOpen]);

  const visibleCategories = useMemo(() => {
    const source = categorySlug ? catalogCategories.filter((category) => category.slug === categorySlug) : catalogCategories;
    if (!search.trim()) return source;
    const query = search.trim().toLocaleLowerCase("ru");
    const matches = source.flatMap((category) => category.products)
      .filter((product) => [product.name, product.description, product.composition]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("ru")
        .includes(query))
      .filter((product, index, products) => products.findIndex((candidate) => candidate.name === product.name) === index);
    // Keep the source label in cached data; translate it when rendering.
    return matches.length > 0 ? [{ slug: "search-results", title: "Нашли для вас", products: matches }] : [];
  }, [catalogCategories, categorySlug, search]);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus({ preventScroll: true });
  }, [searchOpen]);

  const currentStory = storyGroups[promoSlide] || storyGroups[0] || defaultStoryGroups[0];
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const cartTotal = cart.reduce((sum, line) => sum + cartLineTotal(line), 0);
  const cartLocation = address.trim() ? addressWithSingleCity(address, city) : city;
  const highlightedCategory = categorySlug || activeCategory;
  const referralSession = useMemo(() => (
    verifiedPhone && phoneVerificationToken ? { phone: verifiedPhone, token: phoneVerificationToken } : null
  ), [phoneVerificationToken, verifiedPhone]);
  const expireReferralSession = useCallback(() => clearProfileSession(t("Сессия истекла. Войдите в профиль ещё раз.")), [clearProfileSession]);
  const referral = useReferralAccount(STOREFRONT_API_URL, referralSession, expireReferralSession);
  const publicReferralProgram = useReferralProgram(STOREFRONT_API_URL, cashbackView !== null || checkoutOpen);
  const referralProgram = referral.account?.program ?? publicReferralProgram;
  const bonusBalance = referral.account?.balance ?? 0;
  const bonusCap = referralProgram
    ? Math.min(bonusBalance, Math.floor((cartTotal * Math.min(100, Math.max(0, referralProgram.maxBonusPaymentPercent))) / 100))
    : 0;
  const bonusSpend = useBonuses ? bonusCap : 0;
  const payableTotal = Math.max(0, cartTotal - bonusSpend);
  const cashbackViewRef = useRef<CashbackView | null>(null);
  const referralLinkVisit = useRef(false);
  const referralAutoApply = useRef("");
  useEffect(() => { cashbackViewRef.current = cashbackView; }, [cashbackView]);

  // An invitation link (?ref=CODE) keeps the friend's code until the visitor signs in.
  const urlReferralCode = normalizeReferralCode(searchParams.get("ref") || "");
  useEffect(() => {
    queueMicrotask(() => {
      const fromLink = isReferralCode(urlReferralCode) ? urlReferralCode : "";
      let signedIn = false;
      if (fromLink) {
        storeReferralCode(fromLink);
        referralLinkVisit.current = true;
        const url = new URL(window.location.href);
        url.searchParams.delete("ref");
        window.history.replaceState(window.history.state, "", url);
        try {
          signedIn = Boolean(readPhoneAuthSession(window.localStorage.getItem(PHONE_AUTH_SESSION_STORAGE_KEY)));
        } catch {
          // Without storage the visitor is treated as a guest.
        }
      }
      setReferralCodeSuggestion(fromLink || readStoredReferralCode());
      if (fromLink && !signedIn) setCashbackView("code");
    });
  }, [urlReferralCode]);

  const referralAccount = referral.account;
  const applyReferralCode = referral.apply;
  useEffect(() => {
    if (!referralAccount) return;
    const code = readStoredReferralCode();
    if (!code || referralAutoApply.current === code) return;
    if (!referralAccount.canApplyCode || code === referralAccount.code) {
      clearStoredReferralCode();
      queueMicrotask(() => setReferralCodeSuggestion(""));
      return;
    }
    referralAutoApply.current = code;
    void applyReferralCode(code)
      .then(() => {
        clearStoredReferralCode();
        setReferralCodeSuggestion("");
        setReferralCodeNotice("");
        if (cashbackViewRef.current !== null || referralLinkVisit.current) setCashbackView("applied");
      })
      .catch((error: unknown) => {
        const status = (error as { status?: number }).status ?? 0;
        if (status >= 400 && status < 500 && status !== 401) clearStoredReferralCode();
        setReferralCodeNotice(error instanceof Error ? error.message : t("Не удалось применить промокод"));
        if (cashbackViewRef.current !== null || referralLinkVisit.current) setCashbackView("code");
      });
  }, [applyReferralCode, referralAccount]);

  const scrollToCatalogCategory = (slug: string) => {
    if (categorySlug) return;
    setSearch("");
    setSearchOpen(false);
    setActiveCategory(slug);

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        document.getElementById(slug)?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    });
  };

  useEffect(() => {
    if (phoneCodeRetryAfter <= 0) return;
    const timer = window.setInterval(() => {
      setPhoneCodeRetryAfter((current) => Math.max(0, current - 1));
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [phoneCodeRetryAfter]);

  const openProduct = (product: Product, historyMode: "push" | "replace" = "push") => {
    if (product.available === false) return;
    setModalQuantity(1);
    setModifierSelections({});
    setCompositionView("composition");
    setCompositionOpen(false);
    setSelected(product);
    writeOverlayQuery("product", product.slug, historyMode);
  };

  const closeProduct = () => {
    if (window.history.state?.storefrontOverlay === "product") {
      window.history.back();
      return;
    }
    writeOverlayQuery("product", null, "replace");
    setCompositionOpen(false);
    setModifierSelections({});
    setSelected(null);
  };

  const addCartLine = (product: Product, quantity: number, modifiers: SelectedModifier[]) => {
    if (product.available === false || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) return;
    const key = cartLineKey(product.id, modifiers);
    const unitPrice = product.price + modifiers.reduce(
      (sum, modifier) => sum + (
        modifier.priceScope === "per-product"
          ? modifier.price * modifier.quantity
          : 0
      ),
      0,
    );
    setCart((current) => {
      const found = current.find((line) => line.key === key);
      return found
        ? current.map((line) => line.key === key
          ? { ...line, quantity: Math.min(20, line.quantity + quantity) }
          : line)
        : [...current, { key, product, quantity, unitPrice, modifiers }];
    });
  };

  const addToCart = (product: Product, quantity = 1, modifiers: SelectedModifier[] = []) => {
    if (product.available === false) return;
    if (!address) {
      setPendingCartLine({ product, quantity, modifiers });
      setSelected(product);
      if (deliveryType === "pickup") setPickupLocationSelected(true);
      setAddressOpen(true);
      return;
    }
    addCartLine(product, quantity, modifiers);
    setPendingCartLine(null);
    writeOverlayQuery("product", null, "replace");
    setSelected(null);
  };

  const changeQuantity = (lineKey: string, delta: number) => {
    setCart((current) => current
      .map((line) => line.key === lineKey
        ? { ...line, quantity: Math.min(20, line.quantity + delta) }
        : line)
      .filter((line) => line.quantity > 0));
  };

  const finishPendingCartAdd = () => {
    if (pendingCartLine) {
      addCartLine(pendingCartLine.product, pendingCartLine.quantity, pendingCartLine.modifiers);
      setPendingCartLine(null);
      writeOverlayQuery("product", null, "replace");
      setSelected(null);
    }
  };

  const closeAddress = () => {
    setAddressOpen(false);
    setPendingCartLine(null);
    if (resumeCheckoutAfterAddress) {
      setResumeCheckoutAfterAddress(false);
      if (address) createCheckoutAttempt();
      else setCartOpen(true);
    }
  };

  const saveAddress = () => {
    if (!deliveryLocation) {
      if (draftAddress.trim()) setAddressSearchRequest((current) => current + 1);
      return;
    }
    setAddress(deliveryLocation.address);
    setAddressOpen(false);
    finishPendingCartAdd();
    if (resumeCheckoutAfterAddress) {
      setResumeCheckoutAfterAddress(false);
      createCheckoutAttempt();
    }
  };

  const savePickup = () => {
    if (!pickupLocationSelected) return;
    setAddress(pickupAddress);
    setAddressOpen(false);
    finishPendingCartAdd();
    if (resumeCheckoutAfterAddress) {
      setResumeCheckoutAfterAddress(false);
      createCheckoutAttempt();
    }
  };

  const openDeliveryType = (type: DeliveryType) => {
    setDeliveryType(type);
    if (type === "pickup") {
      const firstLocation = pickupLocations[0];
      setSelectedPickupLocationId((current) => current ?? firstLocation?.id ?? null);
      setPickupLocationSelected(Boolean(firstLocation));
    } else {
      setDraftAddress(address);
      setDeliveryLocation(null);
    }
    setAddressOpen(true);
  };

  const openAccount = () => {
    setProfileSection("menu");
    if (hasProfileSession) {
      setMenuOpen(true);
      return;
    }
    setPhoneAuthMethod("choose");
    setPhoneCodeRequested(false);
    setPhoneCode("");
    setPhoneAuthMessage("");
    setPhoneAuthPurpose("profile");
    setTurnstileToken("");
    setTurnstileResetKey((current) => current + 1);
    setPhoneAuthOpen(true);
  };

  const requireCashbackLogin = (next: CashbackView) => {
    setPendingCashbackView(next);
    setPhoneAuthMethod("choose");
    setPhoneCodeRequested(false);
    setPhoneCode("");
    setPhoneAuthMessage("");
    setPhoneAuthPurpose("cashback");
    setTurnstileToken("");
    setTurnstileResetKey((current) => current + 1);
    setPhoneAuthOpen(true);
  };

  const changeCashbackView = (next: CashbackView | null) => {
    setCashbackView(next);
    if (next !== "code") setReferralCodeNotice("");
  };

  const createCheckoutAttempt = () => {
    const key = typeof window.crypto?.randomUUID === "function"
      ? window.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setCheckoutIdempotencyKey(key);
    setCheckoutError("");
    setPlacedOrder(null);
    setCartOpen(false);
    setPhoneAuthOpen(false);
    setCheckoutOpen(true);
  };

  const openProfileOrder = (order: ProfileOrder) => {
    if (!verifiedPhone || !phoneVerificationToken) return;
    setSelectedProfileOrder(order);
    setProfileOrderDetail(null);
    setProfileOrderDetailError("");
    setProfileOrderDetailLoading(true);
    setCancelOrderOpen(false);
    setCancelOrderError("");
  };

  const closeProfileOrder = () => {
    if (cancelOrderBusy) return;
    setSelectedProfileOrder(null);
    setProfileOrderDetail(null);
    setProfileOrderDetailError("");
    setCancelOrderOpen(false);
    setCancelOrderError("");
  };

  const cancelProfileOrder = async () => {
    if (
      !selectedProfileOrder
      || !verifiedPhone
      || !phoneVerificationToken
      || !canCancelSelectedProfileOrder
    ) return;
    setCancelOrderBusy(true);
    setCancelOrderError("");
    try {
      const response = await fetch(
        `${STOREFRONT_API_URL}/auth/orders/${encodeURIComponent(selectedProfileOrder.id)}/cancel?phone=${encodeURIComponent(verifiedPhone)}`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${phoneVerificationToken}` },
        },
      );
      const body = await response.json().catch(() => null) as {
        message?: string | string[];
        status?: ProfileOrder["status"];
      } | null;
      if (response.status === 401) {
        clearProfileSession(t("Сессия истекла. Войдите в профиль ещё раз."));
        return;
      }
      if (!response.ok || body?.status !== "cancelled") {
        const message = Array.isArray(body?.message) ? body.message.join(", ") : body?.message;
        throw new Error(message || t("Не удалось отменить заказ"));
      }
      setProfileOrderDetail((current) => current ? { ...current, status: "cancelled" } : current);
      setSelectedProfileOrder((current) => current ? { ...current, status: "cancelled" } : current);
      setCancelOrderOpen(false);
      setProfileRefreshIndex((current) => current + 1);
    } catch (reason) {
      setCancelOrderError(reason instanceof Error ? reason.message : t("Не удалось отменить заказ"));
      setProfileRefreshIndex((current) => current + 1);
    } finally {
      setCancelOrderBusy(false);
    }
  };

  const continueToCheckout = () => {
    if (!address) {
      setResumeCheckoutAfterAddress(true);
      openDeliveryType(deliveryType);
      return;
    }
    createCheckoutAttempt();
  };

  const beginCheckout = () => {
    if (orderingClosed) {
      setDeliveryInfoOpen(true);
      return;
    }
    setCartOpen(false);
    setCheckoutError("");
    setPhoneAuthMessage("");
    const phone = normalizePhone(checkoutForm.phone);
    if (phoneVerificationToken && verifiedPhone === phone) {
      continueToCheckout();
      return;
    }
    setPhoneAuthMethod("choose");
    setPhoneAuthPurpose("checkout");
    setPhoneAuthOpen(true);
  };

  const editCheckoutAddress = () => {
    setResumeCheckoutAfterAddress(true);
    setCheckoutOpen(false);
    if (deliveryType === "delivery") {
      setDraftAddress(address);
      setDeliveryLocation(null);
    } else {
      setPickupLocationSelected(true);
    }
    setAddressOpen(true);
  };

  const updateCheckoutField = <Key extends keyof CheckoutForm>(key: Key, value: CheckoutForm[Key]) => {
    setCheckoutForm((current) => ({ ...current, [key]: value }));
  };

  const updateCheckoutPhone = (value: string) => {
    const normalized = normalizePhone(value);
    if (normalized !== verifiedPhone) {
      setPhoneVerificationToken("");
      setVerifiedPhone("");
      setProfileData(null);
      try {
        window.localStorage.removeItem(PHONE_AUTH_SESSION_STORAGE_KEY);
      } catch {
        // The in-memory session is still cleared.
      }
    }
    setPhoneAuthMethod("choose");
    setPhoneCodeRequested(false);
    setPhoneCode("");
    setPhoneAuthMessage("");
    setPhoneCodeRetryAfter(0);
    updateCheckoutField("phone", value);
  };

  const logoutProfile = () => {
    clearProfileSession();
    setPhoneCodeRequested(false);
    setPhoneCode("");
    setPhoneAuthMessage("");
  };

  const requestPhoneCode = async () => {
    const phone = normalizePhone(checkoutForm.phone);
    if (!/^(?:\+996\d{9}|\+7\d{10})$/.test(phone)) {
      setPhoneAuthMessage(t("Введите телефон в формате +996 XXX XXX XXX."));
      return;
    }
    if (!turnstileToken) {
      setPhoneAuthMessage(t("Подтвердите, что вы не робот."));
      return;
    }
    const captchaToken = turnstileToken;
    setPhoneAuthMethod("sms");
    setPhoneAuthBusy(true);
    setPhoneAuthMessage("");
    try {
      const response = await fetch(`${STOREFRONT_API_URL}/auth/request-code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, captchaToken }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        const message = Array.isArray(body?.message) ? body.message.join(", ") : body?.message;
        if (Number.isInteger(body?.retryAfterSeconds)) setPhoneCodeRetryAfter(body.retryAfterSeconds);
        throw new Error(message || t("Не удалось отправить код"));
      }
      if (body?.verified === true && typeof body.verificationToken === "string") {
        completePhoneVerification(
          normalizePhone(body.phone || phone),
          body.verificationToken,
          Number(body.expiresInSeconds) || 1_800,
        );
        return;
      }
      setPhoneCodeRequested(true);
      setPhoneCode("");
      setPhoneCodeRetryAfter(Number(body?.retryAfterSeconds) || 60);
      setPhoneAuthMessage(t("Код отправлен по SMS"));
    } catch (error) {
      setPhoneAuthMessage(error instanceof Error ? error.message : t("Не удалось отправить код"));
    } finally {
      setPhoneAuthBusy(false);
      setTurnstileToken("");
      setTurnstileResetKey((current) => current + 1);
    }
  };

  const completePhoneVerification = (
    phone: string,
    verificationToken: string,
    expiresInSeconds: number,
  ) => {
    setPhoneVerificationToken(verificationToken);
    setVerifiedPhone(phone);
    setPhoneAuthMessage(t("Телефон подтверждён"));
    setPhoneAuthOpen(false);
    try {
      window.localStorage.setItem(PHONE_AUTH_SESSION_STORAGE_KEY, JSON.stringify({
        phone,
        verificationToken,
        expiresAt: Date.now() + Math.max(1, expiresInSeconds) * 1_000,
      } satisfies StoredPhoneAuthSession));
    } catch {
      // The verified token remains available for the current visit.
    }
    if (phoneAuthPurpose === "profile") {
      setProfileSection("menu");
      setMenuOpen(true);
      return;
    }
    if (phoneAuthPurpose === "cashback") {
      const next = pendingCashbackView ?? "home";
      setPendingCashbackView(null);
      // A friend's code typed before signing in is applied as soon as the account loads.
      setCashbackView(next === "code" && readStoredReferralCode() ? "home" : next);
      return;
    }
    continueToCheckout();
  };

  const verifyPhoneCode = async () => {
    const phone = normalizePhone(checkoutForm.phone);
    if (!/^\d{6}$/.test(phoneCode)) {
      setPhoneAuthMessage(t("Введите шестизначный код"));
      return;
    }
    setPhoneAuthBusy(true);
    setPhoneAuthMessage("");
    try {
      const response = await fetch(`${STOREFRONT_API_URL}/auth/verify-code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, code: phoneCode }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        const message = Array.isArray(body?.message) ? body.message.join(", ") : body?.message;
        throw new Error(message || t("Не удалось подтвердить номер"));
      }
      completePhoneVerification(
        phone,
        body.verificationToken,
        Number(body.expiresInSeconds) || 1_800,
      );
    } catch (error) {
      setPhoneAuthMessage(error instanceof Error ? error.message : t("Не удалось подтвердить номер"));
    } finally {
      setPhoneAuthBusy(false);
    }
  };

  const submitOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!cart.length || checkoutSubmitting) return;
    if (orderingClosed) {
      setCheckoutError(t("Кухня сейчас закрыта. {0}.", { "0": deliveryAvailability.opensLabel }));
      return;
    }
    const orderApiUrl = STOREFRONT_API_URL;

    const phone = normalizePhone(checkoutForm.phone);
    if (!/^(?:\+996\d{9}|\+7\d{10})$/.test(phone)) {
      setCheckoutError(t("Введите телефон в формате +996 XXX XXX XXX или +7 XXX XXX-XX-XX."));
      return;
    }
    if (!phoneVerificationToken || verifiedPhone !== phone) {
      setCheckoutError(t("Сначала подтвердите номер кодом из SMS."));
      return;
    }

    setCheckoutSubmitting(true);
    setCheckoutError("");
    try {
      const response = await fetch(`${orderApiUrl}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: checkoutIdempotencyKey,
          verificationToken: phoneVerificationToken,
          regionSlug,
          deliveryType,
          customerName: checkoutForm.customerName.trim(),
          phone,
          address,
          ...(deliveryType === "delivery" &&
          deliveryLocation?.address === address &&
          isValidDeliveryCoordinates(deliveryLocation.coordinates) ? {
              latitude: deliveryLocation.coordinates[0],
              longitude: deliveryLocation.coordinates[1],
            } : {}),
          apartment: checkoutForm.apartment.trim(),
          entrance: checkoutForm.entrance.trim(),
          floor: checkoutForm.floor.trim(),
          intercom: checkoutForm.intercom.trim(),
          comment: checkoutForm.comment.trim(),
          paymentMethod: checkoutForm.paymentMethod,
          ...(bonusSpend > 0 ? { bonusAmount: bonusSpend } : {}),
          utensilsCount: noUtensils ? 0 : utensilsCount,
          noUtensils,
          kitItems: cartKitItems.map((item) => ({
            id: item.id,
            quantity: selectedKitQuantity(item.quantity, kitAdjustments[item.id]),
          })),
          items: cart.map((line) => ({
            productId: line.product.id,
            quantity: line.quantity,
            modifiers: line.modifiers.map((modifier) => ({
              groupId: modifier.groupId,
              itemId: modifier.itemId,
              quantity: modifier.quantity,
            })),
          })),
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        const message = Array.isArray(body?.message) ? body.message.join(", ") : body?.message;
        throw new Error(message || t("Не удалось отправить заказ. Попробуйте ещё раз."));
      }
      if (
        !body
        || typeof body.id !== "string"
        || body.id.length < 8
        || !["new", "confirmed", "preparing", "ready", "delivering", "completed", "cancelled"].includes(body.status)
        || typeof body.total !== "number"
      ) {
        throw new Error(t("Сервер не подтвердил сохранение заказа. Корзина сохранена — попробуйте ещё раз."));
      }
      setPlacedOrder(body as PlacedOrder);
      setProfileRefreshIndex((current) => current + 1);
      setUseBonuses(false);
      referral.reload();
      setPhoneCode("");
      setPhoneCodeRequested(false);
      setPhoneAuthMethod("choose");
      setCart([]);
      setKitAdjustments({});
      setPendingCartLine(null);
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : t("Не удалось отправить заказ. Попробуйте ещё раз."));
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const openPromo = (index: number) => {
    setPromoSlide(index);
    setPromoPage(0);
    setPromoOpen(true);
    writeOverlayQuery("storyInspect", String(index + 1), "push");
  };

  const changePromo = (delta: number) => {
    const pageCount = currentStory.pages.length;
    if (delta > 0 && promoPage < pageCount - 1) {
      setPromoPage((current) => current + 1);
      return;
    }
    if (delta < 0 && promoPage > 0) {
      setPromoPage((current) => current - 1);
      return;
    }

    const nextGroup = (promoSlide + delta + storyGroups.length) % storyGroups.length;
    setPromoSlide(nextGroup);
    setPromoPage(delta < 0 ? storyGroups[nextGroup].pages.length - 1 : 0);
    writeOverlayQuery("storyInspect", String(nextGroup + 1), "replace");
  };

  const closePromo = () => {
    if (window.history.state?.storefrontOverlay === "storyInspect") {
      window.history.back();
      return;
    }
    writeOverlayQuery("storyInspect", null, "replace");
    setPromoOpen(false);
  };

  const allCatalogProducts = catalogCategories.flatMap((category) => category.products);
  const relatedNames = [
    "Шаурдельфия",
    "Шаурфорния",
    "Соус спайси",
    "Темпура с креветками спайси",
    "Запечённый с лососем терияки",
    "Соус соевый",
    "Филадельфия лайт",
    "Филадельфия с лососем",
    "Том Ям с кальмаром и креветками",
    "Хрустящая креветка и соус аригато",
    "Том Ям с креветками",
    "Запеченная калифорния",
    "Запечённый с креветками",
    "Запечённый с кальмаром и пармезаном",
    "Темпура с лососем терияки",
    "Просто огурец",
    "Имбирь маринованный",
    "Даку 2.0",
  ];
  const potatoRelatedNames = [
    "Филадельфия с лососем",
    "Филадельфия лайт",
    "Запечённый с лососем терияки",
    "Снежная калифорния",
    "Запеченная калифорния",
    "Том Ям с креветками",
    "Просто огурец",
    "Темпура с лососем терияки",
    "Запечённый с креветками",
    "Темпура с лососем",
    "Хитовый",
    "Наггетсы куриные",
    "Хрустящая креветка и соус аригато",
    "Темпура с креветками спайси",
    "Том Ям с кальмаром и креветками",
    "Соус спайси",
    "Соус соевый",
    "Даку 2.0",
  ];
  const relatedForSelected = selected?.name === "Картофель фри" ? potatoRelatedNames : relatedNames;
  const related = selected?.modalKind === "related" || selected?.modalKind === "addons"
    ? (selected.id === 11301 || selected.name === "Картофель фри"
      ? relatedForSelected
        .map((name) => allCatalogProducts.find((product) => product.name === name))
        .filter((product): product is Product => product !== undefined && product.available !== false)
      : allCatalogProducts
        .filter((product) => product.id !== selected.id && product.available !== false)
        .slice(0, 18))
    : [];
  const cartProductIds = new Set(cart.map((line) => line.product.id));
  const cartRecommendations = [
    ...relatedNames.map((name) => allCatalogProducts.find((product) => product.name === name)),
    ...allCatalogProducts,
  ]
    .filter((product): product is Product => product !== undefined && product.available !== false)
    .filter((product, index, products) => !cartProductIds.has(product.id) && products.findIndex((candidate) => candidate.id === product.id) === index)
    .slice(0, 12);
  const modifierGroups = selected?.modifierGroups || [];
  const nutritionValues = [
    { value: selected?.calories, label: t("ккал") },
    { value: selected?.protein, label: t("белок") },
    { value: selected?.fat, label: t("жиры") },
    { value: selected?.carbs, label: t("углеводы") },
  ];
  // The API represents unspecified nutrition with zeros. Once nutrition is
  // provided, zero is still a valid value for an individual nutrient.
  const hasNutrition = nutritionValues.some(({ value }) => typeof value === "number" && Number.isFinite(value) && value > 0);
  const productMetrics = [
    ...(typeof selected?.weight === "number" && Number.isFinite(selected.weight) && selected.weight > 0
      ? [{ value: selected.weight, label: t("граммы") }] : []),
    ...(hasNutrition ? nutritionValues.filter((metric): metric is { value: number; label: string } => (
      typeof metric.value === "number" && Number.isFinite(metric.value) && metric.value >= 0
    )) : []),
  ];
  const hasComposition = Boolean(selected?.composition?.trim());
  const hasEquipment = selectedKitItems.length > 0;
  const selectedModifiersForCart = modifierGroups.flatMap((group) =>
    group.items
      .filter((item) => (
        item.enabled !== false &&
        (modifierSelections[group.id]?.[item.id] || 0) > 0
      ))
      .map((item) => {
        const maximumQuantity = modifierItemMaximum(group, item);
        return {
          groupId: group.id,
          groupTitle: group.title,
          itemId: item.id,
          itemName: item.name,
          price: item.price,
          quantity: Math.min(
            maximumQuantity,
            Math.max(1, modifierSelections[group.id]?.[item.id] || 1),
          ),
          priceScope: group.priceScope ?? "per-product",
        };
      }));
  const configuredModalTotal = selected
    ? configuredProductTotal(selected, modalQuantity, selectedModifiersForCart)
    : 0;
  const selectedModifierUnits = selectedModifiersForCart.reduce(
    (sum, item) => sum + item.quantity,
    0,
  );
  const modifiersComplete = modifierGroups.every((group) => {
    const groupSelections = modifierSelections[group.id] || {};
    const activeItems = group.items.filter((item) => item.enabled !== false);
    const selectedEntries = Object.entries(groupSelections)
      .filter(([, quantity]) => Number.isInteger(quantity) && quantity > 0);
    const count = selectedEntries.length;
    const minimum = group.required ? Math.max(1, group.minSelections || 1) : group.minSelections || 0;
    const maximum = group.selectionType === "single"
      ? 1
      : group.maxSelections ?? activeItems.length;
    const selectionsValid = selectedEntries.every(([itemId, quantity]) => {
      const item = activeItems.find((candidate) => candidate.id === itemId);
      return Boolean(
        item
        && quantity <= modifierItemMaximum(group, item)
        && (group.selectionType === "multiple" || quantity === 1),
      );
    });
    return selectionsValid && count >= minimum && count <= maximum;
  }) && selectedModifierUnits <= MAX_MODIFIER_UNITS;

  const toggleModifier = (groupId: string, itemId: string) => {
    const group = modifierGroups.find((candidate) => candidate.id === groupId);
    const item = group?.items.find((candidate) => candidate.id === itemId);
    if (!group || !item || item.enabled === false) return;
    setModifierSelections((current) => {
      const groupSelections = current[groupId] || {};
      const alreadySelected = (groupSelections[itemId] || 0) > 0;
      if (group.selectionType === "single") {
        const totalUnits = Object.values(current)
          .flatMap((selections) => Object.values(selections))
          .reduce((sum, quantity) => sum + quantity, 0);
        if (!alreadySelected && Object.keys(groupSelections).length === 0 && totalUnits >= MAX_MODIFIER_UNITS) {
          return current;
        }
        const minimum = group.required ? Math.max(1, group.minSelections || 1) : group.minSelections || 0;
        if (alreadySelected && minimum > 0) return current;
        return { ...current, [groupId]: alreadySelected ? {} : { [itemId]: 1 } };
      }
      if (alreadySelected) {
        if (modifierItemMaximum(group, item) > 1) return current;
        const nextGroupSelections = { ...groupSelections };
        delete nextGroupSelections[itemId];
        return { ...current, [groupId]: nextGroupSelections };
      }
      const selectedItems = Object.values(groupSelections).filter((quantity) => quantity > 0).length;
      if (group.maxSelections !== undefined && selectedItems >= group.maxSelections) return current;
      const totalUnits = Object.values(current)
        .flatMap((selections) => Object.values(selections))
        .reduce((sum, quantity) => sum + quantity, 0);
      if (totalUnits >= MAX_MODIFIER_UNITS) return current;
      return { ...current, [groupId]: { ...groupSelections, [itemId]: 1 } };
    });
  };

  const changeModifierQuantity = (groupId: string, itemId: string, delta: -1 | 1) => {
    const group = modifierGroups.find((candidate) => candidate.id === groupId);
    const item = group?.items.find((candidate) => candidate.id === itemId);
    if (!group || group.selectionType !== "multiple" || !item || item.enabled === false) return;
    const maximumQuantity = modifierItemMaximum(group, item);
    setModifierSelections((current) => {
      const groupSelections = current[groupId] || {};
      const quantity = groupSelections[itemId];
      if (!Number.isInteger(quantity) || quantity < 1) return current;
      const totalUnits = Object.values(current)
        .flatMap((selections) => Object.values(selections))
        .reduce((sum, value) => sum + value, 0);
      if (delta > 0 && totalUnits >= MAX_MODIFIER_UNITS) return current;
      const nextQuantity = quantity + delta;
      const nextGroupSelections = { ...groupSelections };
      if (nextQuantity < 1) delete nextGroupSelections[itemId];
      else if (nextQuantity <= maximumQuantity) nextGroupSelections[itemId] = nextQuantity;
      else return current;
      return { ...current, [groupId]: nextGroupSelections };
    });
  };

  const navigateProduct = (delta: number) => {
    if (!selected) return;
    const uniqueProducts = allCatalogProducts
      .filter((product) => product.available !== false)
      .filter((product, index, items) => items.findIndex((item) => item.id === product.id) === index);
    const index = uniqueProducts.findIndex((product) => product.id === selected.id);
    if (index < 0) return;
    openProduct(uniqueProducts[(index + delta + uniqueProducts.length) % uniqueProducts.length], "replace");
  };

  useEffect(() => {
    if (!promoOpen) return;
    const timer = window.setTimeout(() => {
      if (promoPage < currentStory.pages.length - 1) {
        setPromoPage((current) => current + 1);
        return;
      }
      const nextGroup = (promoSlide + 1) % storyGroups.length;
      setPromoSlide(nextGroup);
      setPromoPage(0);
      writeOverlayQuery("storyInspect", String(nextGroup + 1), "replace");
    }, 30_000);
    return () => window.clearTimeout(timer);
  }, [currentStory.pages.length, promoOpen, promoPage, promoSlide, storyGroups]);

  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const productSlug = params.get("product");
      const product = productSlug
        ? catalogCategories
          .flatMap((category) => category.products)
          .find((item) => item.slug === productSlug && item.available !== false)
        : null;
      setSelected(product || null);
      if (!product) {
        setCompositionOpen(false);
        setModifierSelections({});
      }

      const storyNumber = Number(params.get("storyInspect"));
      if (Number.isInteger(storyNumber) && storyNumber >= 1 && storyNumber <= storyGroups.length) {
        setPromoSlide(storyNumber - 1);
        setPromoPage(0);
        setPromoOpen(true);
      } else {
        setPromoOpen(false);
      }
    };

    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, [catalogCategories, storyGroups]);

  useEffect(() => {
    const locked = Boolean(selected || compositionOpen || addressOpen || cartOpen || cartKitOpen || deliveryInfoOpen || phoneAuthOpen || checkoutOpen || promoOpen || menuOpen || cityPickerOpen || selectedProfileOrder || cashbackView);
    if (!locked) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [selected, compositionOpen, addressOpen, cartOpen, cartKitOpen, deliveryInfoOpen, phoneAuthOpen, checkoutOpen, promoOpen, menuOpen, cityPickerOpen, selectedProfileOrder, cashbackView]);

  useEffect(() => {
    if (categorySlug) return;

    let frame = 0;
    const updateActiveCategory = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        const isDesktop = window.innerWidth > 720;
        const anchor = isDesktop ? 190 : 208;
        let nextCategory = "";

        for (const category of visibleCategories) {
          const section = document.getElementById(category.slug);
          if (section && section.getBoundingClientRect().top <= anchor) {
            nextCategory = category.slug;
          } else {
            break;
          }
        }

        setActiveCategory((current) => current === nextCategory ? current : nextCategory);
        frame = 0;
      });
    };

    updateActiveCategory();
    window.addEventListener("scroll", updateActiveCategory, { passive: true });
    window.addEventListener("resize", updateActiveCategory);
    return () => {
      window.removeEventListener("scroll", updateActiveCategory);
      window.removeEventListener("resize", updateActiveCategory);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [categorySlug, visibleCategories]);

  useEffect(() => {
    if (searchOpen) return;
    const nav = categoryNavRef.current;
    const item = nav?.querySelector<HTMLElement>(`[data-category-slug="${highlightedCategory}"]`);
    if (!nav || !item) return;
    const targetLeft = window.innerWidth <= 720
      ? 100
      : (nav.clientWidth - item.clientWidth) / 2;
    nav.scrollTo({
      left: item.offsetLeft - targetLeft,
      behavior: "smooth",
    });
  }, [highlightedCategory, searchOpen]);

  useEffect(() => {
    const row = promoRowRef.current;
    if (!row) return;
    if (window.innerWidth > 720) {
      row.scrollLeft = 92;
      return;
    }
    let index = 0;
    const timer = window.setInterval(() => {
      const lastIndex = Math.max(0, Math.floor((row.scrollWidth - row.clientWidth) / 132));
      index = index >= lastIndex ? 0 : index + 1;
      row.scrollTo({ left: index * 132, behavior: "smooth" });
    }, 5_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="site">
      {canChooseCity && cityPickerOpen ? (
        <div className="city-picker-overlay" role="dialog" aria-modal="true" aria-labelledby="city-picker-title">
          <section className="city-picker-modal">
            <button
              className="city-picker-close"
              type="button"
              aria-label={t("Закрыть и выбрать первый доступный город")}
              onClick={() => chooseCity(regionOptions[0] || defaultRegions[0])}
            >×</button>
            <h2 id="city-picker-title">{t("Выберите город")}</h2>
            <p>{t("Чтобы показать доступное меню")}<br />{t("и время доставки")}</p>
            <div className="city-picker-options">
              {regionOptions.map((option) => (
                <button key={option.slug} type="button" onClick={() => chooseCity(option)}>{t(option.name)}</button>
              ))}
            </div>
          </section>
        </div>
      ) : null}
      <section className="brand-hero" aria-label="Salmon Lovers Club">
        <picture className="brand-main">
          <source media="(max-width: 720px)" srcSet="/mobile-header-1600-transparent-v2.png" />
          <img src="/desktop-header-20260726-v3.png" alt={t("Накта суши")} />
        </picture>
        <img className="brand-smile" src={encodeURI("/смайлик.webp")} alt="" aria-hidden="true" />
        <a className="download-app download-app-nakta" href={ANDROID_APP_URL} aria-label={t("Скачайте приложение Накта суши")}>
          <span className="app-badge-logo" aria-hidden="true"><img src="/favicon.jpg" alt="" /></span>
          <strong>{t("Скачайте")}<br />{t("приложение")}</strong>
        </a>
      </section>

      <div className="store-shell">
        <header className="delivery-header">
          <button type="button" className="cat-avatar" aria-label={hasProfileSession ? t("Открыть профиль") : t("Войти в профиль")} onClick={openAccount}><Icon path={mdiAccountOutline} size={1.25} aria-hidden="true" /></button>
          <div className="brand-shortcuts" aria-label={t("Способ получения заказа")}>
            <button type="button" className={`brand-shortcut ${deliveryType === "delivery" ? "active" : "muted"}`} aria-pressed={deliveryType === "delivery"} onClick={() => openDeliveryType("delivery")}><img src="/delivery.png" alt="" /><span>{t("Доставка")}</span></button>
            <button type="button" className={`brand-shortcut pickup-shortcut ${deliveryType === "pickup" ? "active" : "muted"}`} aria-pressed={deliveryType === "pickup"} onClick={() => openDeliveryType("pickup")}><img src="/pickup.png" alt="" /><span>{t("Самовывоз")}</span></button>
          </div>
          <div className="order-location-bar">
            <div className="city-select" ref={citySelectRef}>
              <button className="city-button" disabled={!canChooseCity} aria-expanded={canChooseCity ? cityOpen : undefined} aria-haspopup={canChooseCity ? "listbox" : undefined} onClick={() => setCityOpen((current) => !current)}>{city ? t(city) : <span className="city-skeleton" aria-label={t("Город")} />} {canChooseCity ? <span className={`city-chevron${cityOpen ? " open" : ""}`} aria-hidden="true" /> : null}</button>
              {canChooseCity && cityOpen ? <div className="city-dropdown" role="listbox" aria-label={t("Город")}>
                {regionOptions.filter((option) => option.name !== city).map((option) => <button key={option.slug} role="option" aria-selected={city === option.name} onClick={() => chooseCity(option)}>{t(option.name)}</button>)}
              </div> : null}
            </div>
            <button className="address-button" onClick={() => { if (deliveryType === "delivery") { setDraftAddress(address); setDeliveryLocation(null); } else { setPickupLocationSelected(true); } setAddressOpen(true); }}>{address || (deliveryType === "pickup" ? t("Выберите ресторан для самовывоза") : t("Введите адрес доставки"))}</button>
            <div className="delivery-mode" aria-label={orderingClosed ? t("Кухня закрыта. {0}", { "0": deliveryAvailability.opensLabel }) : deliveryType === "pickup" ? t("Самовывоз примерно 40 минут") : t("Доставка примерно 45 минут")}>
              <div className="desktop-mode-icons"><button type="button" className={deliveryType === "delivery" ? "active" : "muted"} aria-pressed={deliveryType === "delivery"} onClick={() => openDeliveryType("delivery")}><img src="/delivery.png" alt="" /><span>{t("Доставка")}</span></button><button type="button" className={deliveryType === "pickup" ? "active" : "muted"} aria-pressed={deliveryType === "pickup"} onClick={() => openDeliveryType("pickup")}><img src="/pickup.png" alt="" /><span>{t("Самовывоз")}</span></button></div>
              <span className="delivery-connector" aria-hidden="true" />
              <div className={`delivery-status${orderingClosed ? " closed" : ""}`}><strong>{orderingClosed ? t("Закрыто") : deliveryType === "pickup" ? t("Самовывоз") : t("Доставка")}</strong><small>{orderingClosed ? deliveryAvailability.opensLabel : deliveryType === "pickup" ? t("~40 минут") : t("от ~45 минут")}</small></div>
            </div>
          </div>
          <button type="button" className="cashback-button" onClick={() => changeCashbackView("home")}><BonusCoin /><span>{t("Кешбэк")}</span></button>
          <button className="cart-button" onClick={() => setCartOpen(true)}>{t("Корзина")}{cartCount > 0 ? <> <NumberTicker value={cartTotal} format={money} /></> : ""}</button>
        </header>

        {orderingClosed ? (
          <section className="closed-kitchen-card" aria-live="polite">
            <h2>{t("Мы откроемся")}<br />{t("в ")}{deliveryOpenTime}</h2>
            <p>{t("Сейчас кухня не работает. Немного отдохнём и откроемся снова.")}</p>
            <small>{deliveryAvailability.opensLabel}</small>
            <button type="button" onClick={() => setDeliveryInfoOpen(true)}>{t("График работы")}</button>
          </section>
        ) : null}

        <div className={`promo-row${regionalPromotions?.length === 0 ? " promo-row-empty" : ""}`} aria-label={t("Акции")} aria-busy={regionalPromotions === null} ref={promoRowRef}>
          {regionalPromotions
            ? regionalPromotions.map((promotion, index) => <button className="promo-card" key={promotion.id} onClick={() => openPromo(index)} aria-label={t("Открыть акцию: {0}", { "0": promotion.title })}><img src={promotion.image} alt={promotion.title} /></button>)
            : Array.from({ length: 6 }, (_, index) => <span className="promo-card promo-card-skeleton" key={index} aria-hidden="true" />)}
        </div>

        <nav className="category-nav" aria-label={t("Категории меню")} ref={categoryNavRef}>
          <div className={`search-pill ${searchOpen || search ? "search-open" : ""}`}><button className="search-toggle" type="button" onPointerDown={openSearch} onClick={openSearch} aria-label={t("Открыть поиск")} aria-expanded={searchOpen || Boolean(search)}><span>⌕</span></button><input ref={searchInputRef} type="search" value={search} onFocus={openSearch} onBlur={() => { if (!search) setSearchOpen(false); }} onKeyDown={(event) => { if (event.key === "Escape") { setSearch(""); setSearchOpen(false); event.currentTarget.blur(); } }} onChange={(event) => setSearch(event.target.value)} placeholder={searchOpen ? t("Что ищем?") : t("Поиск")} aria-label={t("Поиск блюд")} /></div>
          {catalogCategories.map((category) => (
            <a
              key={category.slug}
              href={categorySlug ? `/category/${category.slug}?region=${regionSlug}` : `#${category.slug}`}
              data-category-slug={category.slug}
              className={category.slug === highlightedCategory ? "active" : ""}
              onClick={() => setActiveCategory(category.slug)}
            >{t(category.title)}</a>
          ))}
        </nav>

        <main className="catalog">
          {!categorySlug && catalogCategories.length > 0 ? (
            <section className="category-showcase" id="catalog-categories" aria-labelledby="category-showcase-title">
              <div className="category-showcase-heading">
                <h1 id="category-showcase-title">{t("Категории")}</h1>
              </div>
              <div className="category-showcase-grid">
                {catalogCategories.map((category, index) => {
                  const previewImage = categoryImage(category);
                  const activeCategoryCard = activeCategory === category.slug;
                  return (
                    <button
                      type="button"
                      className={`category-showcase-card${activeCategoryCard ? " active" : ""}`}
                      key={category.slug}
                      onClick={() => scrollToCatalogCategory(category.slug)}
                    >
                      <span className="category-showcase-art">
                        {previewImage ? <img src={previewImage} alt="" loading={index < 6 ? "eager" : "lazy"} fetchPriority={index < 3 ? "high" : undefined} /> : <span className="category-showcase-placeholder" aria-hidden="true">🍣</span>}
                      </span>
                      <span className="category-showcase-name">{t(category.title)}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}
          {categorySlug && visibleCategories[0] ? <h1>{t(visibleCategories[0].title)}{t(" в ")}{t(city)}</h1> : null}
          {catalogLoading ? <div className="product-grid catalog-skeleton" aria-busy="true" aria-label={t("Загружаем меню…")}>{Array.from({ length: 8 }, (_, index) => <span className="product-card product-card-skeleton" key={index} />)}</div> : null}
          {catalogError ? <div className="empty-search" role="alert">{catalogError} <button type="button" className="underline" onClick={() => window.dispatchEvent(new Event(CATALOG_UPDATED_EVENT))}>{t("Повторить")}</button></div> : null}
          {!catalogLoading && !catalogError && visibleCategories.length === 0 ? <div className="empty-search">{t("Ничего не нашли — попробуйте другое название")}</div> : null}
          {visibleCategories.map((category, categoryIndex) => (
            <section className="category-section" id={category.slug} key={category.slug}>
              {!categorySlug ? search.trim()
                ? <h2 className="category-title">{t(category.title)}</h2>
                : <Link href={`/category/${category.slug}?region=${regionSlug}`} className="category-title">{t(category.title)}</Link>
                : null}
              <div className="product-grid">
                {category.products.map((product, productIndex) => {
                  const productCartLines = cart.filter((line) => line.product.id === product.id);
                  const productCartLine = productCartLines[0] ?? null;
                  const productCartQuantity = productCartLines.reduce((sum, line) => sum + line.quantity, 0);

                  return <article className={`product-card${product.available === false ? " unavailable" : ""}`} data-product-id={product.id} key={`${category.slug}-${product.id}`} role="button" aria-disabled={product.available === false} aria-label={t("Открыть {0}", { "0": product.name })} onClick={() => { if (product.available !== false) openProduct(product); }} tabIndex={product.available === false ? -1 : 0} onKeyDown={(event) => { if (product.available !== false && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); openProduct(product); } }}>
                    <div className="product-image-wrap">
                      <ProductArt product={product} mode="card" loading={categoryIndex === 0 && productIndex < 6 ? "eager" : "lazy"} fetchPriority={categoryIndex === 0 && productIndex < 2 ? "high" : undefined} />
                      {product.available === false ? <span className="product-finished">{t("Закончилось")}</span> : null}
                    </div>
                    <div className="product-body">
                      <div className="product-name-row">
                        <div className="product-name">{t(product.name)}</div>
                      </div>
                      <div className={`product-actions${productCartLine ? " has-quantity" : ""}`}>{productCartLine ? <div className="product-quantity-controls" role="group" aria-label={t("Количество {0}", { "0": product.name })}><button type="button" aria-label={t("Уменьшить {0}", { "0": product.name })} onClick={(event) => { event.stopPropagation(); changeQuantity(productCartLine.key, -1); }}>−</button><span>{productCartQuantity}</span><button type="button" aria-label={t("Увеличить {0}", { "0": product.name })} disabled={productCartLine.quantity >= 20} onClick={(event) => { event.stopPropagation(); changeQuantity(productCartLine.key, 1); }}>+</button></div> : <><span className="product-price"><b>{money(product.price)}</b>{product.oldPrice && product.oldPrice > product.price ? <small>{money(product.oldPrice)}</small> : null}</span>{product.available === false ? null : <button aria-label={t("Добавить {0}", { "0": product.name })} onClick={(event) => { event.stopPropagation(); if (product.modifierGroups?.length) openProduct(product); else addToCart(product); }}>+</button>}</>}</div>
                    </div>
                  </article>;
                })}
              </div>
            </section>
          ))}
        </main>
      </div>

      {!categorySlug ? (
        <section className="seo-intro" aria-labelledby="seo-intro-title">
          <h2 id="seo-intro-title">{t("Накта суши — доставка суши и роллов в Бишкеке и Оше")}</h2>
          <p>{t("Заказывайте роллы, суши, сеты, поке и горячие блюда онлайн. Выберите город, укажите адрес доставки или удобную точку самовывоза — актуальное меню и цены всегда доступны на сайте Nakta Sushi.")}</p>
          <nav aria-label={t("Популярные разделы меню")}>
            <Link href="/category/rolly-2">{t("Роллы")}</Link>
            <Link href="/category/sety-2">{t("Сеты")}</Link>
            <Link href="/category/susi-i-sasimi-2">{t("Суши и сашими")}</Link>
            <Link href="/category/goracie-bluda">{t("Горячие блюда")}</Link>
          </nav>
        </section>
      ) : null}

      <footer className="footer" id="contacts">
        <div className="footer-brand"><img className="footer-logo" src="/logo.webp" alt={t("Накта суши")} /><span>{footerCompanyName}</span></div>
        <a className="footer-app-link footer-app-nakta" href={ANDROID_APP_URL} aria-label={t("Скачайте приложение Накта суши")}>
          <span className="app-badge-logo" aria-hidden="true"><img src="/favicon.jpg" alt="" /></span>
          <strong>{t("Скачайте")}<br />{t("приложение")}</strong>
        </a>
        <div className="footer-contacts">
          <b>{t("Контакты")}</b>
          <span><i aria-hidden="true"><Icon path={mdiPhoneOutline} size={0.85}/></i><small>{t("Телефон")}</small><a href={contactPhoneHref(footerPhone)}>{footerPhone}</a></span>
          <span><i aria-hidden="true"><Icon path={mdiEmailOutline} size={0.85}/></i><small>{t("Электронная почта")}</small><a href={`mailto:${footerEmail}`}>{footerEmail}</a></span>
          {siteContacts.address ? <span className="footer-address"><i aria-hidden="true"><Icon path={mdiMapMarkerOutline} size={0.95}/></i><small>{t("Адрес")}</small><a href={`https://yandex.com/maps/?text=${encodeURIComponent(siteContacts.address)}`} target="_blank" rel="noopener noreferrer">{siteContacts.address}</a></span> : null}
          {siteContacts.instagram ? <a className="footer-instagram" href={instagramHref(siteContacts.instagram)} target="_blank" rel="noopener noreferrer" aria-label={`Instagram @${siteContacts.instagram}`}><span className="footer-instagram-logo" aria-hidden="true"><Icon path={mdiInstagram} size={1.2}/></span><span><small>Instagram</small><strong>@{siteContacts.instagram}</strong></span><Icon path={mdiChevronRight} size={0.8} aria-hidden="true"/></a> : null}
        </div>
        <div className="footer-links"><a href="/privacy">{t("Конфиденциальность")}</a><span>•</span><a href="/terms">{t("Условия")}</a><span>•</span><a href="/delete-account">{t("Удаление аккаунта")}</a><span>•</span><a href="/legal">{t("Все документы")}</a><span>•</span><a href="/jobs">{t("Работа")}</a><span>•</span><a href="/about">{t("О нас")}</a></div>
        <div className="footer-legal">
          <p><a href="/legal">{t("Правовая информация")}</a></p>
        </div>
      </footer>

      {cartCount > 0 ? <button className="mobile-cart-button" data-minimum-label={t("Минимальная сумма собрана!")} onClick={() => setCartOpen(true)}><span>{t("Далее")}</span><b><NumberTicker value={cartTotal} format={money} /></b></button> : null}

      {menuOpen ? (
        <div className="overlay profile-overlay" role="dialog" aria-modal="true" aria-label={t("Профиль")} onMouseDown={(event) => { if (event.target === event.currentTarget) setMenuOpen(false); }}>
          <section className={`profile-modal${profileSection === "orders" ? " profile-orders-screen" : ""}`}>
            {hasProfileSession ? <>
              <header className={`profile-screen-header${profileSection === "menu" ? " profile-menu-header" : ""}${profileSection === "orders" ? " profile-orders-header" : ""}`}>
                <button type="button" onClick={() => profileSection === "menu" ? setMenuOpen(false) : setProfileSection("menu")} aria-label={t("Назад")}><Icon path={mdiArrowLeft} size={1} aria-hidden="true" /></button>
                <h2>{profileSection === "settings" ? t("Настройки") : ""}</h2>
                <span />
              </header>
              <div className={`profile-account profile-section-${profileSection}`}>
                {profileSection === "menu" ? <>
                  <div className="profile-account-card">
                    <div><small>{t("Привет!")}</small><strong>{verifiedPhone}</strong></div>
                    <button type="button" onClick={logoutProfile}>{t("Выйти ")}<Icon path={mdiLogout} size={0.72} aria-hidden="true" /></button>
                  </div>
                  <nav className="profile-account-menu" aria-label={t("Разделы профиля")}>
                    <button type="button" onClick={() => { setProfileOrderTab("active"); setProfileSection("orders"); }}><Icon path={mdiShoppingOutline} size={1} aria-hidden="true" /><b>{t("Мои заказы")}</b><Icon path={mdiChevronRight} size={0.95} aria-hidden="true" /></button>
                    <button type="button" onClick={() => { setMenuOpen(false); changeCashbackView("home"); }}><Icon path={mdiWalletOutline} size={1} aria-hidden="true" /><b>{t("Кешбэк и бонусы")}</b><Icon path={mdiChevronRight} size={0.95} aria-hidden="true" /></button>
                    <button type="button" onClick={() => setProfileSection("settings")}><Icon path={mdiCogOutline} size={1} aria-hidden="true" /><b>{t("Настройки")}</b><Icon path={mdiChevronRight} size={0.95} aria-hidden="true" /></button>
                    <a href={supportHref}><Icon path={mdiMessageReplyTextOutline} size={1} aria-hidden="true" /><b>{t("Поддержка")}</b><Icon path={mdiChevronRight} size={0.95} aria-hidden="true" /></a>
                    <a href="/about"><Icon path={mdiInformationOutline} size={1} aria-hidden="true" /><b>{t("О нас")}</b><Icon path={mdiChevronRight} size={0.95} aria-hidden="true" /></a>
                  </nav>
                  <div className="profile-menu-footer"><img src="/логотип.png" alt={t("Накта суши")} /><a href="/legal">{t("Правовая информация")}</a><small>{t("Версия 0.1.0")}</small></div>
                </> : null}

                {profileSection === "orders" ? <>
                  <h2 className="profile-orders-title">{t("Мои заказы")}</h2>
                  <div className="profile-order-tabs" role="tablist">
                    <button className={profileOrderTab === "active" ? "active" : ""} type="button" role="tab" aria-selected={profileOrderTab === "active"} onClick={() => setProfileOrderTab("active")}>{t("Активные")}</button>
                    <button className={profileOrderTab === "history" ? "active" : ""} type="button" role="tab" aria-selected={profileOrderTab === "history"} onClick={() => setProfileOrderTab("history")}>{t("История")}</button>
                  </div>
                  <div className="profile-order-list">
                    {profileLoading ? <p className="profile-empty">{t("Загружаем заказы…")}</p> : (profileOrderTab === "active" ? profileData?.currentOrders : profileData?.orderHistory)?.length ? (profileOrderTab === "active" ? profileData?.currentOrders : profileData?.orderHistory)?.map((order) => <button className="profile-order-card" type="button" key={order.id} onClick={() => openProfileOrder(order)}>
                      <span className={`profile-order-status status-${order.status}`}>{profileOrderStatuses[order.status]}</span>
                      <span className="profile-order-main"><span><b>{t("Заказ №")}{publicOrderNumber(order)}</b><small>{profileOrderDate(order.createdAt)} · {order.deliveryType === "pickup" ? t("самовывоз") : t("доставка")}</small></span><strong>{money(order.total)} <i>›</i></strong></span>
                      <span className="profile-order-delivery"><i aria-hidden="true"><Icon path={mdiShoppingOutline} size={0.8} /></i><span><b>{order.deliveryType === "pickup" ? t("Самовывоз") : t("Доставка")}</b><small>{order.address || t("Загружаем адрес…")}</small></span></span>
                    </button>) : <div className="profile-orders-empty"><span className="profile-orders-empty-art" aria-hidden="true"><Icon path={mdiFoodTakeoutBoxOutline} size={3.15} /><Icon path={mdiFish} size={1.55} /></span><p>{t("Пока здесь пусто,")}<br />{t("пора сделать первый заказ!")}</p><button type="button" onClick={() => setMenuOpen(false)}>{t("Меню")}</button></div>}
                  </div>
                </> : null}

                {profileSection === "settings" ? <>
                  <section className="profile-settings-field profile-language-field"><span>{t("Язык сайта")}</span><SiteLanguageSelector /></section>
                  <section className="profile-settings-field"><span>{t("Телефон аккаунта")}</span><strong>{verifiedPhone}</strong></section>
                  <a className="profile-settings-link" href="/legal">{t("Правовая информация ")}<span>›</span></a>
                  <button type="button" className="profile-logout" onClick={logoutProfile}>{t("Выйти из профиля ")}<span><Icon path={mdiLogout} size={0.9} aria-hidden="true" /></span></button>
                </> : null}
              </div>
            </> : <>
              <header className="profile-screen-header profile-menu-header"><button type="button" onClick={() => setMenuOpen(false)} aria-label={t("Назад")}><Icon path={mdiArrowLeft} size={1} aria-hidden="true" /></button><h2 /><span /></header>
              <div className="profile-account profile-section-menu">
                <div className="profile-language-guest"><SiteLanguageSelector /></div>
                <nav className="profile-account-menu profile-guest-menu" aria-label={t("Меню профиля")}>
                  <button type="button" onClick={() => { setMenuOpen(false); setPhoneAuthMethod("choose"); setPhoneCodeRequested(false); setPhoneCode(""); setPhoneAuthMessage(""); setPhoneAuthPurpose("profile"); setTurnstileToken(""); setTurnstileResetKey((current) => current + 1); setPhoneAuthOpen(true); }}><Icon path={mdiAccountCircleOutline} size={1} aria-hidden="true" /><b>{t("Вход в личный кабинет")}</b><Icon path={mdiChevronRight} size={0.95} aria-hidden="true" /></button>
                  <a href={supportHref}><Icon path={mdiMessageReplyTextOutline} size={1} aria-hidden="true" /><b>{t("Поддержка")}</b><Icon path={mdiChevronRight} size={0.95} aria-hidden="true" /></a>
                  <a href="/about"><Icon path={mdiInformationOutline} size={1} aria-hidden="true" /><b>{t("О нас")}</b><Icon path={mdiChevronRight} size={0.95} aria-hidden="true" /></a>
                </nav>
                <div className="profile-menu-footer"><img src="/логотип.png" alt={t("Накта суши")} /><a href="/legal">{t("Правовая информация")}</a><small>{t("Версия 0.1.0")}</small></div>
              </div>
            </>}
          </section>
        </div>
      ) : null}

      {promoOpen ? (
        <div className="promo-overlay" role="dialog" aria-modal="true" aria-label={t(currentStory.title)} onMouseDown={(event) => { if (event.target === event.currentTarget) closePromo(); }}>
          <button className="story-arrow story-arrow-left" onClick={() => changePromo(-1)} aria-label={t("Предыдущая акция")}>←</button>
          <article className={`story-card story-${currentStory.kind}`}>
            <img key={currentStory.pages[promoPage]?.src || currentStory.pages[0].src} className="story-image" src={currentStory.pages[promoPage]?.src || currentStory.pages[0].src} alt={t(currentStory.title)} />
            <div className="story-progress" aria-label={t("Следующая страница через 30 секунд")}>
              {currentStory.pages.map((page, index) => (
                <span className={`story-progress-segment${index < promoPage ? " complete" : ""}${index === promoPage ? " active" : ""}`} key={page.src}>
                  {index === promoPage ? <i key={`${promoSlide}-${promoPage}`} /> : null}
                </span>
              ))}
            </div>
            <button className="story-close" onClick={closePromo} aria-label={t("Закрыть")}>×</button>
            {currentStory.cta ? <button className="story-cta" type="button" onClick={() => { if (currentStory.ctaUrl) window.open(currentStory.ctaUrl, "_blank", "noopener,noreferrer"); }}>{t(currentStory.cta)}</button> : null}
          </article>
          <button className="story-arrow story-arrow-right" onClick={() => changePromo(1)} aria-label={t("Следующая акция")}>→</button>
        </div>
      ) : null}

      {selected && !addressOpen ? (
        <div className="overlay product-overlay" role="dialog" aria-modal={!compositionOpen} aria-hidden={compositionOpen || undefined} inert={compositionOpen} aria-label={t(selected.name)} onMouseDown={(event) => { if (event.target === event.currentTarget) closeProduct(); }}>
          <ProductSheet key={selected.id} className={`product-modal product-modal-${selected.modalKind || "related"}`} onClose={closeProduct}>
            <button className="modal-close" onClick={closeProduct} aria-label={t("Закрыть")}>×</button>
            <div className="modal-art"><ProductArt product={selected} mode="detail" /></div>
            <div className="modal-info">
              <div className="modal-arrows"><button onClick={() => navigateProduct(-1)}>{t("←   Предыдущее")}</button><span>·</span><button onClick={() => navigateProduct(1)}>{t("Следующее   →")}</button></div>
              <div className="modal-description"><div className="modal-description-header"><h2>{t(selected.name)}</h2></div>{selected.description ? <p>{selected.description}</p> : null}</div>
              {productMetrics.length || hasComposition || hasEquipment ? <div className="nutrition">
                {productMetrics.length ? <div className="nutrition-values" style={{ gridTemplateColumns: `repeat(${productMetrics.length}, minmax(0, 1fr))` }}>{productMetrics.map(({ value, label }) => <div key={label}><b>{value}</b><small>{label}</small></div>)}</div> : null}
                {hasComposition || hasEquipment ? <div className={`nutrition-actions${hasComposition && hasEquipment ? " has-equipment" : ""}`}>{hasComposition ? <button type="button" onClick={() => { setCompositionView("composition"); setCompositionOpen(true); }}>{t("Состав")}</button> : null}{hasEquipment ? <button type="button" onClick={() => { setCompositionView("equipment"); setCompositionOpen(true); }}>{t("Комплектация")}</button> : null}</div> : null}
              </div> : null}
              {modifierGroups.length ? <div className="modifier-groups">{modifierGroups.map((group) => {
                const selectedQuantities = modifierSelections[group.id] || {};
                const presentation = group.presentation ?? "rows";
                const minimumSelections = group.required
                  ? Math.max(1, group.minSelections || 1)
                  : group.minSelections || 0;
                const selectedItems = Object.values(selectedQuantities)
                  .filter((quantity) => quantity > 0).length;
                return <section className={`modifier-group modifier-group-${group.selectionType} modifier-presentation-${presentation}`} key={group.id}>
                  <div className="modifier-heading"><h3>{group.title}</h3>{group.required && selectedItems < minimumSelections ? <span>{t("Нужно выбрать")}</span> : null}</div>
                  <div className="modifier-options">{group.items.filter((item) => item.enabled !== false).map((item) => {
                    const modifierQuantity = selectedQuantities[item.id] || 0;
                    const chosen = modifierQuantity > 0;
                    const maximumQuantity = modifierItemMaximum(group, item);
                    const art = item.image ? <img src={item.image} alt="" /> : <span className="modifier-option-placeholder" />;
                    const copy = <span><strong>{t(item.name)}</strong><small>{item.price ? `+${money(item.price)}` : money(0)}</small></span>;
                    if (group.selectionType === "multiple" && chosen && maximumQuantity > 1) {
                      return <div className="modifier-option selected has-quantity" key={item.id}>
                        {art}
                        {copy}
                        <span className="modifier-option-quantity" role="group" aria-label={t("Количество {0}", { "0": item.name })}>
                          <button type="button" aria-label={t("Уменьшить количество {0}", { "0": item.name })} onClick={() => changeModifierQuantity(group.id, item.id, -1)}>−</button>
                          <b aria-live="polite">{modifierQuantity}</b>
                          <button type="button" aria-label={t("Увеличить количество {0}", { "0": item.name })} disabled={modifierQuantity >= maximumQuantity || selectedModifierUnits >= MAX_MODIFIER_UNITS} onClick={() => changeModifierQuantity(group.id, item.id, 1)}>+</button>
                        </span>
                      </div>;
                    }
                    return <button type="button" className={`modifier-option ${chosen ? "selected" : ""}`} key={item.id} onClick={() => toggleModifier(group.id, item.id)} aria-pressed={chosen}>
                      {art}
                      {copy}
                      <i>{chosen ? "✓" : "+"}</i>
                    </button>;
                  })}</div>
                </section>;
              })}</div> : null}
              {selected.modalKind === "related" || selected.modalKind === "addons" ? <><h3>{t("Вместе вкуснее")}</h3><div className="related-row">{related.map((product) => <article key={`${product.category}-${product.id}`} onClick={() => openProduct(product)}><div className="related-image"><ProductArt product={product} mode="related" /></div><span>{t(product.name)}</span><div className="related-actions"><b>{money(product.price)}</b><button aria-label={t("Добавить {0}", { "0": product.name })} onClick={(event) => { event.stopPropagation(); if (product.modifierGroups?.length) openProduct(product); else addToCart(product); }}>+</button></div></article>)}</div></> : null}
              <div className="modal-buy"><div className="quantity"><button aria-label={t("Уменьшить количество")} disabled={modalQuantity === 1} onClick={() => setModalQuantity((current) => Math.max(1, current - 1))}>−</button><span>{modalQuantity}</span><button aria-label={t("Увеличить количество")} disabled={modalQuantity >= 20} onClick={() => setModalQuantity((current) => Math.min(20, current + 1))}>+</button></div><button className="buy-button" disabled={selected.available === false || !modifiersComplete} onClick={() => addToCart(selected, modalQuantity, selectedModifiersForCart)}>{selected.available === false ? t("Закончилось") : modifiersComplete ? <>{t("Добавить ")}<NumberTicker value={configuredModalTotal} format={money} /></> : t("Настройте блюдо")}</button></div>
            </div>
          </ProductSheet>
        </div>
      ) : null}

      {compositionOpen && selected ? (
        <div className="overlay composition-overlay" role="dialog" aria-modal="true" aria-labelledby="composition-title">
          <section className="composition-modal">
            <div className="composition-navigation">
              <button type="button" className="composition-close" onClick={closeProduct} aria-label={t("Закрыть карточку блюда")}>×</button>
            </div>
            <h2 id="composition-title">{compositionView === "composition" ? t("Состав") : t("Комплектация")}</h2>
            {compositionView === "composition"
              ? <div className="composition-copy">{selected.composition}</div>
              : <div className="composition-copy equipment-copy">
                  <p>{t("В комплекте с одной порцией этого блюда:")}</p>
                  {selectedKitItems.map((item) => <div key={item.id}><span>{t(item.name)}</span><b>{item.quantity}{t(" шт.")}</b></div>)}
                  {selected.modifierGroups?.length ? <small>{t("Соусы и добавки, выбранные в карточке блюда, будут сохранены в заказе отдельно.")}</small> : null}
                </div>}
            <button type="button" className="composition-return" onClick={() => setCompositionOpen(false)}>{t("Вернуться к блюду")}</button>
          </section>
        </div>
      ) : null}

      {addressOpen ? (
        <div className="overlay address-overlay" role="dialog" aria-modal="true" aria-label={deliveryType === "pickup" ? t("Самовывоз") : t("Адрес доставки")}>
          <div className="address-modal">
            <div className={`map-placeholder ${deliveryType === "pickup" ? "pickup-map yandex-map-host" : "delivery-map yandex-map-host"}`}>
              <button className="map-back" onClick={closeAddress} aria-label={t("Назад")}><Icon path={mdiArrowLeft} size={1} aria-hidden="true" /></button>
              {deliveryType === "delivery" ? (
                <Suspense fallback={<div className="map-state map-state-loading"><span className="map-spinner" aria-hidden="true" /><span>{t("Загружаем карту…")}</span></div>}><YandexDeliveryMap
                  inputId="delivery-address-input"
                  query={draftAddress}
                  region={regionSlug}
                  regionName={city}
                  deliveryZone={selectedRegion?.deliveryZone}
                  searchRequest={addressSearchRequest}
                  onQueryChange={setDraftAddress}
                  onLocationChange={setDeliveryLocation}
                /></Suspense>
              ) : <Suspense fallback={<div className="map-state map-state-loading"><span className="map-spinner" aria-hidden="true" /><span>{t("Загружаем карту…")}</span></div>}><YandexPickupMap
                region={regionSlug}
                yandexUrl={pickupYandexUrl}
                latitude={selectedPickupLocation?.latitude}
                longitude={selectedPickupLocation?.longitude}
                selected={pickupLocationSelected}
              /></Suspense>}
            </div>
            <div className={`address-panel${deliveryType === "delivery" && draftAddress.trim() && !deliveryLocation ? " address-panel-expanded" : ""}`}>
              <button className="modal-close" onClick={closeAddress} aria-label={t("Закрыть")}>×</button>
              <div className="modal-mode-switch" aria-label={t("Способ получения заказа")}>
                <div className="modal-mode-icons">
                  <button className={deliveryType === "delivery" ? "active" : "muted"} aria-label={t("Выбрать доставку")} onClick={() => openDeliveryType("delivery")}><img src="/delivery.png" alt="" /></button>
                  <button className={deliveryType === "pickup" ? "active" : "muted"} aria-label={t("Выбрать самовывоз")} onClick={() => openDeliveryType("pickup")}><img src="/pickup.png" alt="" /></button>
                </div>
                <div><strong>{deliveryType === "pickup" ? t("Самовывоз") : t("Доставка")}</strong><small>{deliveryType === "pickup" ? t("~45 минут") : t("от ~45 минут")}</small></div>
              </div>
              {deliveryType === "pickup" ? <>
                <h2>{t("Самовывоз")}</h2><p>{t("Выберите точку для самовывоза")}<br />{t("из доступных в списке или на карте")}</p>
                <div className="address-city-select">
                  <button className="address-input muted" type="button" disabled={!canChooseCity} aria-expanded={canChooseCity ? addressCityOpen : undefined} onClick={() => setAddressCityOpen((current) => !current)}>{canChooseCity && addressCityOpen ? t("Выберите город") : t(city)}{canChooseCity ? <span className={`city-chevron${addressCityOpen ? " open" : ""}`} aria-hidden="true" /> : null}</button>
                  {canChooseCity && addressCityOpen ? <div className="address-city-options" role="listbox" aria-label={t("Выберите город")}>
                    {regionOptions.map((option) => <button key={option.slug} type="button" role="option" aria-selected={option.slug === regionSlug} onClick={() => chooseCity(option)}>{t(option.name)}</button>)}
                  </div> : null}
                </div>
                <div className="pickup-location-list">
                  {pickupLocations.length > 0 ? pickupLocations.map((location) => {
                    const isSelected = pickupLocationSelected && selectedPickupLocation?.id === location.id;
                    return <button
                      key={location.id}
                      className={`pickup-location ${isSelected ? "selected" : ""}`}
                      onClick={() => {
                        setSelectedPickupLocationId(location.id);
                        setPickupLocationSelected(true);
                      }}
                    >
                      <span className="pickup-radio" />
                      <span>
                        <b>{location.title ? `${t(location.title)} · ${location.address}` : location.address}</b>
                        <small>{location.workingHours || t("Часы работы уточняются")}</small>
                      </span>
                    </button>;
                  }) : <div className="map-state">{t("В этом городе пока нет доступных кухонь")}</div>}
                </div>
                <button className="save-address save-pickup" disabled={!pickupLocationSelected} onClick={savePickup}>{t("Забрать здесь")}</button>
              </> : <>
                <h2>{t("Адрес доставки")}</h2><p>{t("Введите адрес для доставки курьером,")}<br />{t("выберите подсказку или точку на карте")}</p>
                <div className="address-city-select">
                  <button className="address-input muted" type="button" disabled={!canChooseCity} aria-expanded={canChooseCity ? addressCityOpen : undefined} onClick={() => setAddressCityOpen((current) => !current)}>{canChooseCity && addressCityOpen ? t("Выберите город") : t(city)}{canChooseCity ? <span className={`city-chevron${addressCityOpen ? " open" : ""}`} aria-hidden="true" /> : null}</button>
                  {canChooseCity && addressCityOpen ? <div className="address-city-options" role="listbox" aria-label={t("Выберите город")}>
                    {regionOptions.map((option) => <button key={option.slug} type="button" role="option" aria-selected={option.slug === regionSlug} onClick={() => chooseCity(option)}>{t(option.name)}</button>)}
                  </div> : null}
                </div>
                <div className="address-search">
                  <input
                    id="delivery-address-input"
                    className="address-input"
                    autoFocus
                    autoComplete="off"
                    value={draftAddress}
                    onChange={(event) => { setDraftAddress(event.target.value); setDeliveryLocation(null); }}
                    onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); setAddressSearchRequest((current) => current + 1); } }}
                    placeholder={t("Улица и номер дома")}
                  />
                  {draftAddress ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftAddress("");
                        setDeliveryLocation(null);
                        window.requestAnimationFrame(() => document.getElementById("delivery-address-input")?.focus());
                      }}
                      aria-label={t("Очистить адрес")}
                    >×</button>
                  ) : null}
                  <div id="delivery-address-input-suggestions" className="address-suggestions" />
                </div>
                {deliveryLocation ? <div className="resolved-address" aria-live="polite">{deliveryLocation.address}</div> : null}
                <button className="save-address delivery-save" disabled={!deliveryLocation} onClick={saveAddress}>{t("Заказать сюда")}</button>
              </>}
            </div>
          </div>
        </div>
      ) : null}

      {cartOpen ? (
        <div className="drawer-overlay cart-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setCartOpen(false); }}>
          <aside className="cart-drawer" data-filled={cart.length > 0 ? "true" : "false"} aria-label={t("Корзина")}>
            <button className="modal-close" onClick={() => setCartOpen(false)} aria-label={t("Закрыть")}>×</button>
            {cart.length === 0 ? <div className="cart-empty"><span className="cart-empty-mark" aria-hidden="true">🍣</span><div>{t("Место сбора")}<br />{t("вкусных блюд")}</div></div> : <>
              <div className="cart-address">{cartLocation}</div>
              <div className="cart-layout">
                <div className="cart-products-column">
                  <section className="cart-products">
                    <div className="cart-section-heading"><h2>{t("Корзина")}</h2><button aria-label={t("Очистить корзину")} onClick={() => { setCart([]); setKitAdjustments({}); }}><svg className="trash-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16" /><path d="M9 7V5h6v2" /><path d="M6.5 7l.9 12h9.2l.9-12" /><path d="M10 11v5" /><path d="M14 11v5" /></svg><span>{t("Очистить")}</span></button></div>
                    {cart.map((line) => (
                      <div className="cart-line" key={line.key}>
                        <div className="cart-line-art"><ProductArt product={line.product} mode="cart" /></div>
                        <div className="cart-line-copy">
                          <b>{t(line.product.name)}</b>
                          {line.product.description ? <p>{line.product.description}</p> : null}
                          {line.modifiers.length ? <div className="cart-line-modifiers">{line.modifiers.map((modifier) => <span key={`${modifier.groupId}-${modifier.itemId}`}>{modifier.itemName} ×{modifier.quantity}{modifier.price ? ` +${money(modifier.price * modifier.quantity)}` : ""}</span>)}</div> : null}
                          <div className="cart-line-footer"><span><NumberTicker value={cartLineTotal(line)} format={money} /></span><div className="line-controls"><button aria-label={t("Уменьшить {0}", { "0": line.product.name })} onClick={() => changeQuantity(line.key, -1)}>−</button><span>{line.quantity}</span><button aria-label={t("Увеличить {0}", { "0": line.product.name })} disabled={line.quantity >= 20} onClick={() => changeQuantity(line.key, 1)}>+</button></div></div>
                        </div>
                      </div>
                    ))}
                  </section>
                  {cartRecommendations.length > 0 ? <div className="cart-related">
                    <h3>{t("Вместе вкуснее")}</h3>
                    <div className="cart-related-grid">
                      {cartRecommendations.map((product) => <article key={`${product.category}-${product.id}`}>
                        <div className="cart-related-art"><ProductArt product={product} mode="related" /></div>
                        <b>{t(product.name)}</b>
                        <div><span>{money(product.price)}</span><button aria-label={t("Добавить {0}", { "0": product.name })} onClick={() => { if (product.modifierGroups?.length) openProduct(product); else addToCart(product); }}>+</button></div>
                      </article>)}
                    </div>
                  </div> : null}
                </div>
                <section className="cart-options">
                  <div className="cart-kit">
                    <span><b>{t("Комплектация")}</b><small>{cartKitItems.length ? t("приборы и дополнения к блюдам") : t("приборы")}</small></span>
                    <button type="button" onClick={() => setCartKitOpen(true)}>{t("Управлять")}</button>
                  </div>
                  <div className="cart-benefit"><span><b>{t("Промокод или скидка")}</b><small>{t("Нужно будет авторизоваться")}</small></span><button type="button">{t("Ввести")}</button></div>
                  <div className="cart-summary"><button type="button" className="cart-delivery-summary" onClick={() => setDeliveryInfoOpen(true)}><img src={deliveryType === "pickup" ? "/pickup.png" : "/delivery.png"} alt="" /><span><b>{orderingClosed ? t("Кухня закрыта") : deliveryType === "pickup" ? t("Самовывоз") : t("Доставка")}</b><small>{orderingClosed ? deliveryAvailability.opensLabel : deliveryType === "pickup" ? t("Примерно через 40 минут") : t("Примерно через 45 минут")}</small></span><span className="cart-delivery-mobile">{orderingClosed ? t("Кухня закрыта") : deliveryType === "pickup" ? t("Самовывоз") : t("Доставка")} ›</span></button><button className={`checkout${orderingClosed ? " closed" : ""}`} disabled={orderingClosed} onClick={beginCheckout}><span>{orderingClosed ? t("Закрыто") : t("Далее")}</span><b><NumberTicker value={cartTotal} format={money} /></b></button></div>
                </section>
              </div>
            </>}
          </aside>
        </div>
      ) : null}

      {selectedProfileOrder ? (
        <div className="overlay order-details-overlay" role="dialog" aria-modal="true" aria-label={t("Заказ \u2116{0}", { "0": publicOrderNumber(selectedProfileOrder) })} onMouseDown={(event) => { if (event.target === event.currentTarget) closeProfileOrder(); }}>
          <section className="order-details-modal">
            <header>
              <button type="button" onClick={closeProfileOrder} aria-label={t("Назад")}><Icon path={mdiArrowLeft} size={0.96} aria-hidden="true" /></button>
              <h2>{t("Заказ №")}{publicOrderNumber(profileOrderDetail ?? selectedProfileOrder)}</h2>
              <span aria-hidden="true" />
            </header>
            {profileOrderDetailLoading ? <p className="order-details-state">{t("Загружаем детали заказа…")}</p> : profileOrderDetailError ? <p className="order-details-state error">{profileOrderDetailError}</p> : profileOrderDetail ? <div className="order-details-scroll">
              <section className={`order-status-summary${profileOrderDetail.status === "cancelled" ? " cancelled" : ""}`}>
                <Icon path={profileOrderDetail.status === "cancelled" ? mdiCloseCircle : mdiCheckCircle} size={1.04} aria-hidden="true" />
                <span><b>{profileOrderDetail.posStatus ? posStatusLabels[profileOrderDetail.posStatus] || profileOrderDetailStatuses[profileOrderDetail.status] : profileOrderDetailStatuses[profileOrderDetail.status]}</b><small>{profileOrderDate(profileOrderDetail.createdAt)}</small></span>
              </section>
              {profileOrderDetail.posProgress?.itemsTotal ? <section className="kitchen-progress" role="status">
                  <span>{t("Готово ")}{profileOrderDetail.posProgress.itemsReady}{t(" из ")}{profileOrderDetail.posProgress.itemsTotal}{t(" блюд")}</span>
                  <i><em style={{ width: `${Math.min(100, (profileOrderDetail.posProgress.itemsReady / profileOrderDetail.posProgress.itemsTotal) * 100)}%` }} /></i>
                  {profileOrderDetail.posProgress.itemsRejected > 0 ? <small>{t("Отклонено: ")}{profileOrderDetail.posProgress.itemsRejected}</small> : null}
                </section> : null}
              <section className="order-details-section order-items-section"><h3>{t("Состав заказа")}</h3>{profileOrderDetail.items.map((item, index) => <div className={`order-detail-line${item.posStatus === "rejected" ? " rejected" : ""}`} key={`${item.productName}-${index}`}><i className="order-item-quantity">{item.quantity}</i><span><b>{item.productName}</b>{item.modifierSnapshots?.length ? <small>{item.modifierSnapshots.map((modifier) => `${modifier.itemName} ×${modifier.quantity}`).join(", ")}</small> : null}{item.posStatus ? <small className={`kitchen-item-status status-${item.posStatus}`}>{item.posStatus === "ready" ? t("Готово") : item.posStatus === "cooking" ? t("Готовится{0}", { "0": item.posReadyQuantity ? t(" \u00B7 готово {0}", { "0": item.posReadyQuantity }) : "" }) : item.posStatus === "rejected" ? t("Отклонено{0}", { "0": item.posRejectReason ? `: ${item.posRejectReason}` : "" }) : item.posStatus === "accepted" ? t("Принято кухней") : t("Ожидает кухню")}</small> : null}</span><strong>{money(item.lineTotal)}</strong></div>)}{profileOrderDetail.bonusPaid ? <div className="order-detail-bonus"><span>{t("Оплачено бонусами")}</span><b>−{money(profileOrderDetail.bonusPaid)}</b></div> : null}<div className="order-detail-total"><span>{t("Итого")}</span><b>{money(profileOrderDetail.total)}</b></div></section>
              <section className="order-details-section"><h3>{profileOrderDetail.deliveryType === "pickup" ? t("Самовывоз") : t("Доставка")}</h3><div className="order-info-row"><Icon path={mdiMapMarkerOutline} size={0.84} aria-hidden="true" /><span><p className="order-destination">{profileOrderDetail.address || t("Адрес не указан")}</p>{[profileOrderDetail.apartment && t("кв. {0}", { "0": profileOrderDetail.apartment }), profileOrderDetail.entrance && t("подъезд {0}", { "0": profileOrderDetail.entrance }), profileOrderDetail.floor && t("этаж {0}", { "0": profileOrderDetail.floor })].filter(Boolean).length ? <small className="order-destination-details">{[profileOrderDetail.apartment && t("кв. {0}", { "0": profileOrderDetail.apartment }), profileOrderDetail.entrance && t("подъезд {0}", { "0": profileOrderDetail.entrance }), profileOrderDetail.floor && t("этаж {0}", { "0": profileOrderDetail.floor })].filter(Boolean).join(", ")}</small> : null}</span></div>{profileOrderDetail.comment ? <p className="order-comment">{t("Комментарий: ")}{profileOrderDetail.comment}</p> : null}</section>
              <section className="order-details-section"><h3>{t("Оплата и комплектация")}</h3><div className="order-info-row"><Icon path={mdiWalletOutline} size={0.84} aria-hidden="true" /><span><p className="order-destination">{profileOrderDetail.paymentMethod === "cash" ? t("Наличными") : t("Картой")}</p><small className="order-destination-details">{profileOrderDetail.noUtensils ? t("Без палочек") : t("Палочки: {0}", { "0": profileOrderDetail.utensilsCount })}</small><span className="order-kit-detail">{orderKitItemsForDisplay(profileOrderDetail.kitItems).filter((item) => item.quantity > 0).map((item) => <small key={item.id}>{t(item.name)}: {item.quantity}</small>)}</span></span></div></section>
              <a className="order-support-button" href={supportHref}><Icon path={mdiPhoneOutline} size={0.84} aria-hidden="true" />{t("Связаться с поддержкой")}</a>
              {canCancelSelectedProfileOrder ? <button type="button" className="order-cancel-open" onClick={() => { setCancelOrderError(""); setCancelOrderOpen(true); }}>{t("Отменить заказ")}</button> : null}
            </div> : null}
          </section>
        </div>
      ) : null}

      {cancelOrderOpen && canCancelSelectedProfileOrder && selectedProfileOrder ? (
        <div className="overlay order-cancel-overlay" role="alertdialog" aria-modal="true" aria-labelledby="cancel-order-title" onMouseDown={(event) => { if (event.target === event.currentTarget && !cancelOrderBusy) { setCancelOrderOpen(false); setCancelOrderError(""); } }}>
          <section className="order-cancel-confirm">
            <span className="order-cancel-icon" aria-hidden="true">!</span>
            <h2 id="cancel-order-title">{t("Отменить заказ?")}</h2>
            <p>{t("После отмены восстановить заказ не получится.")}</p>
            {cancelOrderError ? <small role="alert">{cancelOrderError}</small> : null}
            <button type="button" className="order-cancel-confirm-button" disabled={cancelOrderBusy} onClick={() => void cancelProfileOrder()}>{cancelOrderBusy ? t("Отменяем…") : t("Да, отменить")}</button>
            <button type="button" className="order-cancel-keep" disabled={cancelOrderBusy} onClick={() => { setCancelOrderOpen(false); setCancelOrderError(""); }}>{t("Оставить заказ")}</button>
          </section>
        </div>
      ) : null}

      {deliveryInfoOpen ? (
        <div className="drawer-overlay delivery-info-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeliveryInfoOpen(false); }}>
          <section className="delivery-info-sheet" role="dialog" aria-modal="true" aria-label={deliveryType === "pickup" ? t("Информация о самовывозе") : t("Информация о доставке")}>
            <button className="delivery-info-close" type="button" onClick={() => setDeliveryInfoOpen(false)} aria-label={t("Закрыть")}>×</button>
            {deliveryType === "pickup" ? (
              <>
                <small>{t("Самовывоз")}</small>
                <h2>{pickupAddress}</h2>
                <p className={`delivery-info-hours${orderingClosed ? " closed" : ""}`}>{orderingClosed ? t("Сейчас закрыто. {0}", { "0": deliveryAvailability.opensLabel }) : deliveryScheduleLabel}<br />{deliveryHoursLabel}</p>
                <div className="delivery-info-details">
                  <h3>{t("Детали")}</h3>
                  <div><span>{t("Время приготовления")}</span><b>{t("~40 мин")}</b></div>
                  <div><span>{t("Стоимость самовывоза")}</span><b>{t("Бесплатно")}</b></div>
                </div>
              </>
            ) : (
              <>
                <small>{freeDeliveryThreshold > 0 ? t("Бесплатная доставка от {0}", { "0": money(freeDeliveryThreshold) }) : t("Бесплатная доставка")}</small>
                <h2>{address || t("Доставка в город {0}", { "0": city })}</h2>
                <p className={`delivery-info-hours${orderingClosed ? " closed" : ""}`}>{orderingClosed ? t("Сейчас закрыто. {0}", { "0": deliveryAvailability.opensLabel }) : deliveryScheduleLabel}<br />{deliveryHoursLabel}</p>
                <div className="delivery-info-details">
                  <h3>{t("Детали")}</h3>
                  <div><span>{t("Время доставки")}</span><b>~{estimatedDeliveryMinutes}{t(" мин")}</b></div>
                  <div><span>{t("Минимальный заказ")}</span><b>{money(minimumOrderAmount)}</b></div>
                  <div><span>{t("Максимальный заказ")}</span><b>{money(maximumOrderAmount)}</b></div>
                  <div><span>{t("Рабочее время")}</span><b>{deliveryHoursLabel}</b></div>
                  <div><span>{t("При заказе до ")}{money(freeDeliveryThreshold)}</span><b>{money(deliveryFee)}</b></div>
                  <div><span>{t("При заказе от ")}{money(freeDeliveryThreshold)}</span><b>{t("Бесплатно")}</b></div>
                  {cartTotal < freeDeliveryThreshold ? <div><span>{t("До бесплатной доставки")}</span><b><NumberTicker value={freeDeliveryThreshold - cartTotal} format={money} /></b></div> : null}
                </div>
              </>
            )}
            <button className="delivery-info-confirm" type="button" onClick={() => setDeliveryInfoOpen(false)}>{t("Понятно")}</button>
          </section>
        </div>
      ) : null}

      {cartKitOpen ? (
        <div className="drawer-overlay cart-kit-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setCartKitOpen(false); }}>
          <aside className="cart-kit-modal" aria-label={t("Комплектация заказа")}>
            <header><h2>{t("Комплектация")}</h2><button type="button" onClick={() => setCartKitOpen(false)} aria-label={t("Закрыть")}>×</button></header>
            <h3>{t("Приборы")}</h3>
            <div className="kit-row"><span className="chopsticks-art" aria-hidden="true"><svg className="chopsticks-icon" viewBox="0 0 64 64"><path d="M12 58 42 8" /><path d="M24 58 54 9" /></svg></span><div><b>{t("Палочки")}</b><div className="kit-quantity"><button disabled={noUtensils || utensilsCount === 0} onClick={() => setUtensilsCount((current) => Math.max(0, current - 1))}>−</button><span>{noUtensils ? 0 : utensilsCount}</span><button disabled={noUtensils || utensilsCount >= 20} onClick={() => setUtensilsCount((current) => Math.min(20, current + 1))}>+</button></div></div><label className="no-utensils"><span><b>{t("Без приборов")}</b><small>{t("Если не используете — это экологично")}</small></span><button role="switch" aria-checked={noUtensils} className={noUtensils ? "active" : ""} onClick={() => setNoUtensils((current) => !current)}><i /></button></label></div>
            <div className="kit-extras">{cartKitItems.map((item) => {
              const quantity = selectedKitQuantity(item.quantity, kitAdjustments[item.id]);
              return <div className="kit-extra" key={item.id}>
                {item.image ? <img src={item.image} alt="" /> : <span className="kit-extra-placeholder" aria-hidden="true" />}
                <span><b>{t(item.name)}</b><span className="kit-quantity kit-extra-quantity">
                  <button type="button" aria-label={t("Уменьшить: {0}", { "0": item.name })} disabled={quantity === 0} onClick={() => setKitAdjustments((current) => ({ ...current, [item.id]: Math.max(0, selectedKitQuantity(item.quantity, current[item.id]) - 1) - item.quantity }))}>−</button>
                  <span>{quantity}</span>
                  <button type="button" aria-label={t("Увеличить: {0}", { "0": item.name })} disabled={quantity >= item.quantity} onClick={() => setKitAdjustments((current) => ({ ...current, [item.id]: Math.min(item.quantity, selectedKitQuantity(item.quantity, current[item.id]) + 1) - item.quantity }))}>+</button>
                </span></span>
              </div>;
            })}</div>
            {!cartKitItems.length ? <p>{t("К выбранным блюдам дополнительная комплектация не предусмотрена.")}</p> : null}
            {toppingProducts.length ? <><h3 className="kit-toppings-title">{t("Дополнительно")}</h3><div className="related-row kit-toppings-row">{toppingProducts.map((product) => <article key={product.id} onClick={() => openProduct(product)}><div className="related-image"><ProductArt product={product} mode="related" /></div><span>{t(product.name)}</span><div className="related-actions"><b>{money(product.price)}</b><button type="button" aria-label={t("Добавить {0}", { "0": product.name })} onClick={(event) => { event.stopPropagation(); if (product.modifierGroups?.length) openProduct(product); else addToCart(product); }}>+</button></div></article>)}</div></> : null}
            <button className="cart-kit-save" type="button" onClick={() => setCartKitOpen(false)}>{t("Готово")}</button>
          </aside>
        </div>
      ) : null}

      <CashbackCenter
        view={cashbackView}
        onViewChange={changeCashbackView}
        signedIn={hasProfileSession}
        program={publicReferralProgram}
        account={referral.account}
        accountLoading={referral.loading}
        accountError={referral.error}
        onRetry={referral.reload}
        onRequireLogin={requireCashbackLogin}
        onApplyCode={referral.apply}
        suggestedCode={referralCodeSuggestion}
        codeNotice={referralCodeNotice}
      />

      {phoneAuthOpen ? (
        <div className="drawer-overlay phone-auth-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !phoneAuthBusy) setPhoneAuthOpen(false); }}>
          <aside className="phone-auth-modal" aria-label={t("Авторизация по номеру телефона")}>
            <button className="phone-auth-close" type="button" onClick={() => setPhoneAuthOpen(false)} aria-label={t("Закрыть")}>×</button>
            <div className="phone-auth-brand" aria-label={t("Накта суши")}><span><img src="/логотип.png" alt="" /></span><strong>{t("НАКТА")}<br />{t("СУШИ")}</strong></div>
            <h2>{phoneCodeRequested ? t("Введите код") : t("Войдите или зарегистрируйтесь")}</h2>
            <p>{phoneCodeRequested
              ? t("Код отправлен на {0}", { "0": checkoutForm.phone })
              : t("Введите номер телефона, чтобы войти в личный кабинет")}</p>
            <form onSubmit={(event) => { event.preventDefault(); if (phoneCodeRequested) void verifyPhoneCode(); }}>
              {!phoneCodeRequested ? (
                <label className="phone-auth-phone-field">
                  <span>{t("Номер телефона")}</span>
                  <span className="phone-auth-input-shell">
                    <Icon path={mdiPhoneOutline} size={1.1} aria-hidden="true" />
                    <b>+996</b>
                    <input
                      autoFocus
                      required
                      aria-label={t("Номер телефона")}
                      autoComplete="tel"
                      inputMode="numeric"
                      maxLength={11}
                      value={checkoutForm.phone.replace(/\D/g, "").replace(/^996/, "").slice(0, 9).replace(/(\d{3})(?=\d)/g, "$1 ")}
                      onChange={(event) => updateCheckoutPhone(`+996${event.target.value.replace(/\D/g, "").replace(/^996/, "").slice(0, 9)}`)}
                      placeholder="555 123 456"
                    />
                  </span>
                </label>
              ) : (
                <label><span>{t("Код подтверждения")}</span><input autoFocus required aria-label={t("Код из SMS")} autoComplete="one-time-code" inputMode="numeric" maxLength={6} value={phoneCode} onChange={(event) => setPhoneCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" /></label>
              )}
              {!phoneCodeRequested ? (
                <div className="phone-auth-turnstile">
                  <span>{t("Проверка, что вы человек")}</span>
                  <TurnstileWidget onToken={setTurnstileToken} resetKey={turnstileResetKey} />
                </div>
              ) : null}
              {phoneAuthMessage ? <div className="phone-auth-message" role="status">{phoneAuthMessage}</div> : null}
              {phoneCodeRequested ? (
                <>
                  <button className="phone-auth-submit" type="submit" disabled={phoneAuthBusy || phoneCode.length !== 6}>{phoneAuthBusy ? t("Подождите…") : t("Подтвердить")}</button>
                  <div className="phone-auth-actions"><button type="button" onClick={() => { setPhoneAuthMethod("choose"); setPhoneCodeRequested(false); setPhoneCode(""); setPhoneAuthMessage(""); setTurnstileToken(""); setTurnstileResetKey((current) => current + 1); }}>{t("Изменить номер")}</button><button type="button" disabled={phoneAuthBusy || phoneCodeRetryAfter > 0} onClick={() => { setPhoneCodeRequested(false); setPhoneCode(""); setPhoneAuthMessage(""); setTurnstileToken(""); setTurnstileResetKey((current) => current + 1); }}>{phoneCodeRetryAfter > 0 ? t("Повторно через {0} сек.", { "0": phoneCodeRetryAfter }) : t("Получить новый код")}</button></div>
                </>
              ) : (
                <button className="phone-auth-submit" type="button" disabled={phoneAuthBusy || checkoutForm.phone.replace(/\D/g, "").length !== 12 || !turnstileToken} onClick={() => void requestPhoneCode()}>{phoneAuthBusy && phoneAuthMethod === "sms" ? t("Отправляем SMS…") : t("Получить код")}</button>
              )}
            </form>
            {!phoneCodeRequested ? <div className="phone-auth-legal">
              <p>{t("Нажимая «Получить код», вы соглашаетесь с ")}<a href="/legal">{t("Согласием на обработку персональных данных")}</a>, <a href="/privacy">{t("Политикой конфиденциальности")}</a>{t(" и ")}<a href="/terms">{t("Условиями использования")}</a>.</p>
              <nav aria-label={t("Правовая информация")}>
                <a href="/privacy"><Icon path={mdiShieldAccountOutline} size={1} aria-hidden="true" />{t("Политика конфиденциальности")}<Icon path={mdiChevronRight} size={1} aria-hidden="true" /></a>
                <a href="/terms"><Icon path={mdiFileDocumentOutline} size={1} aria-hidden="true" />{t("Условия использования")}<Icon path={mdiChevronRight} size={1} aria-hidden="true" /></a>
                <a href="/terms"><Icon path={mdiClipboardTextOutline} size={1} aria-hidden="true" />{t("Условия доставки и оплаты")}<Icon path={mdiChevronRight} size={1} aria-hidden="true" /></a>
              </nav>
            </div> : null}
            <div className="phone-auth-language"><SiteLanguageSelector /></div>
            {phoneAuthPurpose === "checkout" ? <button className="phone-auth-back" type="button" onClick={() => { setPhoneAuthOpen(false); setCartOpen(true); }}>{t("Вернуться в корзину")}</button> : null}
          </aside>
        </div>
      ) : null}

      {checkoutOpen ? (
        <div className="drawer-overlay checkout-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !checkoutSubmitting) setCheckoutOpen(false); }}>
          <aside className="checkout-drawer" aria-label={placedOrder ? t("Заказ принят") : t("Оформление заказа")}>
            {placedOrder ? <section className="checkout-success">
              <div className="checkout-success-mark" aria-hidden="true">✓</div>
              <span>{t("Спасибо!")}</span>
              <h2>{t("Заказ принят")}</h2>
              <p>{t("Номер заказа ")}<b>#{publicOrderNumber(placedOrder)}</b>{t(". Администратор скоро проверит и подтвердит его.")}</p>
              <div><span>{t("К оплате")}</span><b><NumberTicker value={placedOrder.total} format={money} /></b></div>
              {placedOrder.bonusPaid ? <small className="checkout-success-bonus">{t("Оплачено бонусами: {0}", { "0": money(placedOrder.bonusPaid) })}</small> : null}
              <button type="button" onClick={() => { setCheckoutOpen(false); setPlacedOrder(null); }}>{t("Вернуться в меню")}</button>
            </section> : <form className="checkout-form" onSubmit={submitOrder}>
              <header className="checkout-head">
                <button type="button" onClick={() => { setCheckoutOpen(false); setCartOpen(true); }} aria-label={t("Вернуться в корзину")}><Icon path={mdiArrowLeft} size={1.12} aria-hidden="true" /></button>
                <h2>{deliveryType === "pickup" ? t("Самовывоз") : t("Доставка")}</h2>
                <span className="checkout-head-spacer" aria-hidden="true" />
              </header>

              <div className="checkout-scroll">
                <section className="checkout-address-card">
                  <button className="checkout-address-main" type="button" onClick={editCheckoutAddress}>
                    <Icon path={mdiMapMarker} size={1.16} aria-hidden="true" />
                    <strong>{address}</strong>
                    <Icon path={mdiChevronRight} size={1.12} aria-hidden="true" />
                  </button>
                  {deliveryType === "delivery" ? <div className="checkout-address-details">
                    <label><Icon path={mdiOfficeBuildingOutline} size={0.83} aria-hidden="true" /><input aria-label={t("Квартира")} placeholder={t("Квартира")} value={checkoutForm.apartment} onChange={(event) => updateCheckoutField("apartment", event.target.value)} /></label>
                    <label><Icon path={mdiDoorOpen} size={0.83} aria-hidden="true" /><input aria-label={t("Подъезд")} placeholder={t("Подъезд")} value={checkoutForm.entrance} onChange={(event) => updateCheckoutField("entrance", event.target.value)} /></label>
                    <label><Icon path={mdiStairs} size={0.83} aria-hidden="true" /><input aria-label={t("Этаж")} placeholder={t("Этаж")} value={checkoutForm.floor} onChange={(event) => updateCheckoutField("floor", event.target.value)} /></label>
                  </div> : null}
                </section>

                <h3 className="checkout-section-title">{t("Получатель")}</h3>
                <section className="checkout-recipient-card">
                  <label className="checkout-recipient-name">
                    <Icon path={mdiAccountOutline} size={1.2} aria-hidden="true" />
                    <input required autoComplete="name" aria-label={t("Имя получателя")} value={checkoutForm.customerName} onChange={(event) => updateCheckoutField("customerName", event.target.value)} placeholder={t("Ваше имя")} />
                  </label>
                  <span className="checkout-recipient-divider" aria-hidden="true" />
                  <button className="checkout-phone-button" type="button" title={t("Изменить номер телефона")} onClick={() => { setCheckoutOpen(false); setPhoneVerificationToken(""); setVerifiedPhone(""); setPhoneCodeRequested(false); setPhoneCode(""); setPhoneAuthMessage(""); setPhoneAuthMethod("choose"); try { window.localStorage.removeItem(PHONE_AUTH_SESSION_STORAGE_KEY); } catch {} setPhoneAuthOpen(true); }}>
                    <Icon path={mdiPhoneOutline} size={1} aria-hidden="true" />
                    <b>{checkoutForm.phone}</b>
                  </button>
                </section>

                <h3 className="checkout-section-title checkout-payment-title">{t("Оплата")}</h3>
                <div className="checkout-payment" role="radiogroup" aria-label={t("Способ оплаты")}>
                  <button type="button" role="radio" className={checkoutForm.paymentMethod === "cash" ? "active" : ""} aria-checked={checkoutForm.paymentMethod === "cash"} onClick={() => updateCheckoutField("paymentMethod", "cash")}><Icon path={mdiCashMultiple} size={1.12} aria-hidden="true" /><b>{t("Наличными")}</b><span className="checkout-payment-radio" aria-hidden="true"><i /></span></button>
                  <button type="button" role="radio" className={checkoutForm.paymentMethod === "card_on_delivery" ? "active" : ""} aria-checked={checkoutForm.paymentMethod === "card_on_delivery"} onClick={() => updateCheckoutField("paymentMethod", "card_on_delivery")}><Icon path={mdiCreditCardOutline} size={1.12} aria-hidden="true" /><b>{t("Картой")}</b><span className="checkout-payment-radio" aria-hidden="true"><i /></span></button>
                </div>

                {bonusBalance > 0 ? <label className={`checkout-bonus${bonusSpend > 0 ? " active" : ""}${bonusCap === 0 ? " disabled" : ""}`}>
                  <BonusCoin />
                  <span className="checkout-bonus-text">
                    <b>{t("Оплатить бонусами")}</b>
                    <small>{bonusCap === 0
                      ? t("Бонусами сейчас нельзя оплатить этот заказ")
                      : bonusSpend > 0
                        ? t("Спишем {0} из {1}", { "0": money(bonusSpend), "1": money(bonusBalance) })
                        : bonusCap < bonusBalance
                          ? t("Можно списать {0} — до {1}% заказа", { "0": money(bonusCap), "1": referralProgram?.maxBonusPaymentPercent ?? 0 })
                          : t("Можно списать {0}", { "0": money(bonusCap) })}</small>
                  </span>
                  <input type="checkbox" role="switch" checked={bonusSpend > 0} disabled={bonusCap === 0 || checkoutSubmitting} onChange={(event) => setUseBonuses(event.target.checked)} />
                  <span className="checkout-bonus-switch" aria-hidden="true" />
                </label> : null}

                <label className="checkout-comment-field">
                  <Icon path={mdiMessageTextOutline} size={1.02} aria-hidden="true" />
                  <textarea aria-label={t("Пожелания к заказу")} value={checkoutForm.comment} onChange={(event) => updateCheckoutField("comment", event.target.value)} placeholder={t("Пожелания к заказу")} maxLength={500} />
                </label>
                <p className="checkout-terms">{t("Оформляя заказ, вы принимаете ")}<a href="/terms">{t("Условия заказа")}</a></p>
                {checkoutError ? <div className="checkout-error" role="alert">{checkoutError}</div> : null}
              </div>

              <footer className="checkout-footer">
                <div className="checkout-total-block"><span>{t("Итого")}</span><b><NumberTicker value={payableTotal} format={money} /></b>{bonusSpend > 0 ? <small>{t("Бонусами −{0}", { "0": money(bonusSpend) })}</small> : null}</div>
                <button className="checkout-submit" type="submit" disabled={checkoutSubmitting || orderingClosed || !checkoutForm.customerName.trim() || !phoneVerificationToken}>
                  <span>{checkoutSubmitting ? t("Отправляем заказ…") : orderingClosed ? t("Кухня закрыта") : t("Заказать")}</span>
                </button>
              </footer>
            </form>}
          </aside>
        </div>
      ) : null}
    </div>
  );
}
