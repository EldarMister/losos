import { cache } from "react";

const FALLBACK_SITE_URL = "https://naktasushi.com";
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);
// The full menu is several megabytes (images are inlined), too large for the fetch cache,
// so the parsed copy without images is kept in memory instead.
const CATALOG_TTL_MS = 15 * 60_000;
const CATALOG_REVALIDATE_SECONDS = CATALOG_TTL_MS / 1_000;
const CATALOG_RETRY_MS = 60_000;
// A cold server answers with the built-in fallback rather than keep a visitor waiting for the menu.
const COLD_START_WAIT_MS = 2_500;

export type SeoCategory = {
  slug: string;
  title: string;
  sortOrder: number;
};

export type SeoProduct = {
  name: string;
  description: string;
  /** Lowest and highest price across the cities that sell the dish. */
  price: number;
  maxPrice: number;
  image?: string;
};

export type SeoMenuCategory = SeoCategory & { products: SeoProduct[] };

export type SeoRegion = {
  slug: string;
  name: string;
  openTime: string;
  closeTime: string;
  is24Hours: boolean;
  /** 0 = Sunday, as in the admin panel. */
  workingDays: number[];
  estimatedDeliveryMinutes: number | null;
  minimumOrderAmount: number | null;
  deliveryFee: number | null;
  freeDeliveryThreshold: number | null;
  pickupAddresses: string[];
};

export type SeoCatalog = {
  /** False when the API could not be reached and only the built-in fallback is known. */
  live: boolean;
  regions: SeoRegion[];
  categories: SeoMenuCategory[];
};

const fallbackCategories: SeoCategory[] = [
  { slug: "novinki", title: "Новинки", sortOrder: 0 },
  { slug: "hity-prodaz-2", title: "Хиты продаж", sortOrder: 1 },
  { slug: "kombo", title: "Комбо", sortOrder: 2 },
  { slug: "rolly-2", title: "Роллы", sortOrder: 3 },
  { slug: "saurolly-3", title: "Шауроллы", sortOrder: 4 },
  { slug: "tempura-i-zapecennye-rolly-3", title: "Темпура и запеченные роллы", sortOrder: 5 },
  { slug: "susi-i-sasimi-2", title: "Суши и сашими", sortOrder: 6 },
  { slug: "sety-2", title: "Сеты", sortOrder: 7 },
  { slug: "tempurnye-i-zapecennye-sety-2", title: "Темпурные и запеченные сеты", sortOrder: 8 },
  { slug: "poke-2", title: "Поке", sortOrder: 9 },
  { slug: "zakuski-4", title: "Закуски", sortOrder: 10 },
  { slug: "salaty-3", title: "Салаты", sortOrder: 11 },
  { slug: "supy-3", title: "Супы", sortOrder: 12 },
  { slug: "goracie-bluda", title: "Горячие блюда", sortOrder: 13 },
  { slug: "dla-kotika-2", title: "Для котика", sortOrder: 14 },
  { slug: "toppingi-9", title: "Топпинги", sortOrder: 15 },
  { slug: "napitki-4", title: "Напитки", sortOrder: 16 },
];

const fallbackRegion = (slug: string, name: string): SeoRegion => ({
  slug,
  name,
  openTime: "",
  closeTime: "",
  is24Hours: false,
  workingDays: [],
  estimatedDeliveryMinutes: null,
  minimumOrderAmount: null,
  deliveryFee: null,
  freeDeliveryThreshold: null,
  pickupAddresses: [],
});

const fallbackCatalog: SeoCatalog = {
  live: false,
  regions: [fallbackRegion("osh", "Ош")],
  categories: fallbackCategories.map((category) => ({ ...category, products: [] })),
};

const withProtocol = (value: string) => (
  /^https?:\/\//i.test(value) ? value : `https://${value}`
);

export const getSiteUrl = () => {
  const configuredUrl =
    process.env.SITE_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.RAILWAY_PUBLIC_DOMAIN ||
    FALLBACK_SITE_URL;

  try {
    const url = new URL(withProtocol(configuredUrl.trim()));
    if (!LOCAL_HOSTNAMES.has(url.hostname) && url.protocol === "http:") {
      url.protocol = "https:";
    }
    url.pathname = "/";
    url.search = "";
    url.hash = "";
    return url;
  } catch {
    return new URL(FALLBACK_SITE_URL);
  }
};

export const absoluteUrl = (path: string) => new URL(path, getSiteUrl()).toString();

export const categoryPath = (slug: string) => `/category/${encodeURIComponent(slug)}`;

const getCatalogApiUrl = () => (
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "development"
    ? "http://localhost:4000/api"
    : "https://losos-production.up.railway.app/api")
).replace(/\/$/, "");

const isRecord = (value: unknown): value is Record<string, unknown> => (
  Boolean(value) && typeof value === "object" && !Array.isArray(value)
);
const cleanText = (value: unknown, maxLength: number) => (
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, maxLength) : ""
);
const amount = (value: unknown) => (
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : null
);
const clockTime = (value: unknown) => (
  typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : ""
);

const parseRegions = (value: unknown): SeoRegion[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isRecord(item) || item.enabled === false) return [];
    const slug = cleanText(item.slug, 100);
    const name = cleanText(item.name, 100);
    if (!slug || !name) return [];
    const pickupAddresses = Array.isArray(item.pickupLocations)
      ? item.pickupLocations.flatMap((location) => {
        if (!isRecord(location) || location.enabled === false) return [];
        const address = cleanText(location.address, 200);
        return address ? [address] : [];
      })
      : [];
    const workingDays = Array.isArray(item.deliveryWorkingDays)
      ? item.deliveryWorkingDays.filter((day): day is number => Number.isInteger(day) && day >= 0 && day <= 6)
      : [0, 1, 2, 3, 4, 5, 6];
    return [{
      slug,
      name,
      openTime: clockTime(item.deliveryOpenTime),
      closeTime: clockTime(item.deliveryCloseTime),
      is24Hours: item.deliveryIs24Hours === true,
      workingDays: [...new Set(workingDays)].sort(),
      estimatedDeliveryMinutes: amount(item.estimatedDeliveryMinutes) || null,
      minimumOrderAmount: amount(item.minimumOrderAmount),
      deliveryFee: amount(item.deliveryFee),
      freeDeliveryThreshold: amount(item.freeDeliveryThreshold),
      pickupAddresses: [...new Set(pickupAddresses)],
    }];
  });
};

const parseMenu = (value: unknown): SeoMenuCategory[] => {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item, index) => {
    if (!isRecord(item)) return [];
    const slug = cleanText(item.slug, 200);
    const title = cleanText(item.title, 200);
    if (!slug || !title) return [];

    const products = Array.isArray(item.products)
      ? item.products.flatMap((product): SeoProduct[] => {
        if (!isRecord(product) || product.available === false) return [];
        const name = cleanText(product.name, 200);
        const price = amount(product.price);
        if (!name || price === null) return [];
        // Inline data: images cannot be referenced from structured data.
        const image = typeof product.image === "string" && /^https:\/\//i.test(product.image) && product.image.length <= 2_048
          ? product.image
          : undefined;
        return [{
          name,
          description: cleanText(product.description, 400) || cleanText(product.composition, 400),
          price,
          maxPrice: price,
          ...(image ? { image } : {}),
        }];
      })
      : [];

    return [{
      slug,
      title,
      sortOrder: typeof item.sortOrder === "number" ? item.sortOrder : index,
      products,
    }];
  });
};

const mergeMenus = (menus: SeoMenuCategory[][]): SeoMenuCategory[] => {
  const categories = new Map<string, SeoMenuCategory>();
  for (const menu of menus) {
    for (const category of menu) {
      const current = categories.get(category.slug);
      if (!current) {
        categories.set(category.slug, { ...category, products: category.products.map((product) => ({ ...product })) });
        continue;
      }
      current.sortOrder = Math.min(current.sortOrder, category.sortOrder);
      for (const product of category.products) {
        const known = current.products.find((candidate) => candidate.name === product.name);
        if (!known) {
          current.products.push({ ...product });
          continue;
        }
        known.price = Math.min(known.price, product.price);
        known.maxPrice = Math.max(known.maxPrice, product.maxPrice);
        if (!known.description) known.description = product.description;
        if (!known.image && product.image) known.image = product.image;
      }
    }
  }
  return [...categories.values()].sort((left, right) => left.sortOrder - right.sortOrder);
};

async function loadCatalog(): Promise<SeoCatalog> {
  const baseUrl = getCatalogApiUrl();
  const regionsResponse = await fetch(`${baseUrl}/regions`, {
    next: { revalidate: CATALOG_REVALIDATE_SECONDS },
    signal: AbortSignal.timeout(10_000),
  });
  if (!regionsResponse.ok) throw new Error(`Regions request failed: ${regionsResponse.status}`);
  const regions = parseRegions(await regionsResponse.json());
  if (!regions.length) throw new Error("No enabled regions");

  const menus = await Promise.all(regions.map(async (region) => {
    // images=none keeps the response small; an API without the option ignores it and sends the full menu.
    const response = await fetch(`${baseUrl}/categories?region=${encodeURIComponent(region.slug)}&images=none`, {
      next: { revalidate: CATALOG_REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`Catalog request for ${region.slug} failed: ${response.status}`);
    return parseMenu(await response.json());
  }));

  return { live: true, regions, categories: mergeMenus(menus) };
}

/** Next.js signals rendering decisions (dynamic usage, redirects) with errors carrying a digest; they must propagate. */
const isFrameworkSignal = (error: unknown) => isRecord(error) && typeof error.digest === "string";

let catalogCache: { value: SeoCatalog; expiresAt: number } | null = null;
let catalogRequest: Promise<SeoCatalog> | null = null;
let lastCatalogFailureAt = 0;

const refreshCatalog = () => {
  catalogRequest ??= loadCatalog()
    .then((value) => {
      catalogCache = { value, expiresAt: Date.now() + CATALOG_TTL_MS };
      return value;
    })
    .catch((error: unknown) => {
      if (!isFrameworkSignal(error)) {
        lastCatalogFailureAt = Date.now();
        console.warn("SEO catalog is unavailable; using the built-in fallback", error);
      }
      throw error;
    })
    .finally(() => { catalogRequest = null; });
  return catalogRequest;
};

/** Enabled cities and their menu, refreshed in the background so pages never wait on a stale copy. */
export const getSeoCatalog = cache(async (): Promise<SeoCatalog> => {
  const now = Date.now();
  if (catalogCache && catalogCache.expiresAt > now) return catalogCache.value;
  const mayRetry = now - lastCatalogFailureAt > CATALOG_RETRY_MS;
  if (catalogCache) {
    if (mayRetry) void refreshCatalog().catch(() => undefined);
    return catalogCache.value;
  }
  if (!mayRetry) return fallbackCatalog;
  const request = refreshCatalog();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const value = await Promise.race([
      request,
      new Promise<null>((resolve) => { timer = setTimeout(resolve, COLD_START_WAIT_MS, null); }),
    ]);
    if (value) return value;
    // Still loading: this render uses the fallback, the next ones get the menu.
    request.catch(() => undefined);
    return fallbackCatalog;
  } catch (error) {
    if (isFrameworkSignal(error)) throw error;
    return fallbackCatalog;
  } finally {
    clearTimeout(timer);
  }
});

/** Menu sections worth indexing: those with dishes, or every known one while the API is unreachable. */
export const getSeoCategories = async (): Promise<SeoCategory[]> => {
  const catalog = await getSeoCatalog();
  return catalog.categories
    .filter((category) => !catalog.live || category.products.length > 0)
    .map(({ slug, title, sortOrder }) => ({ slug, title, sortOrder }));
};

export const getSeoCategory = async (slug: string) => {
  const catalog = await getSeoCatalog();
  return catalog.categories.find((category) => category.slug === slug) ?? null;
};

const CITY_LOCATIVE: Record<string, string> = {
  "ош": "Оше",
  "бишкек": "Бишкеке",
  "отуз-адыр": "Отуз-Адыре",
  "кара-суу": "Кара-Суу",
  "жалал-абад": "Жалал-Абаде",
  "джалал-абад": "Джалал-Абаде",
  "узген": "Узгене",
  "каракол": "Караколе",
  "токмок": "Токмоке",
  "кант": "Канте",
  "кара-балта": "Кара-Балте",
  "нарын": "Нарыне",
  "талас": "Таласе",
  "баткен": "Баткене",
};

export const cityLocative = (name: string) => CITY_LOCATIVE[name.trim().toLocaleLowerCase("ru")] ?? name.trim();

export const joinRussianList = (items: string[]) => (
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} и ${items[items.length - 1]}`
);

/** "в Оше", "в Оше и Бишкеке" — follows the cities enabled in the admin panel. */
export const deliveryCitiesPhrase = (regions: Pick<SeoRegion, "name">[]) => (
  `в ${joinRussianList((regions.length ? regions : fallbackCatalog.regions).map((region) => cityLocative(region.name)))}`
);

export const formatSom = (value: number) => `${new Intl.NumberFormat("ru-RU").format(value).replace(/ /g, " ")} сом`;
