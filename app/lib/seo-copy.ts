import { deliveryCitiesPhrase, formatSom, joinRussianList, type SeoCatalog, type SeoMenuCategory, type SeoRegion } from "./seo";

/** Russian search copy. Every number comes from the catalog, so the text stays true when the admin panel changes. */

const CATEGORY_ABOUT: Record<string, string> = {
  "роллы": "Роллы — основа меню TOTOSUSHI: маки и урамаки с рыбой, морепродуктами, сливочным сыром и овощами. Здесь собраны и классические вкусы, и фирменные сочетания.",
  "темпура и запеченные роллы": "Горячие роллы для тех, кто любит потеплее: в хрустящем кляре темпура или запечённые под соусом. Подаются тёплыми, поэтому особенно хороши сразу после доставки.",
  "темпурные и запеченные сеты": "Наборы горячих роллов — темпура и запечённые вкусы в одном заказе.",
  "суши и сашими": "Суши и сашими — для ценителей чистого вкуса: рис с рыбой и морепродуктами или тонкая нарезка без риса.",
  "сеты": "Сеты — наборы из нескольких видов роллов и суши. Удобно заказать на компанию, семью или праздник и попробовать сразу несколько вкусов.",
  "комбо": "Комбо — готовые наборы блюд, которые удобно заказать одним кликом.",
  "поке": "Поке — сытные боулы с рисом, рыбой или морепродуктами, овощами и соусом.",
  "закуски": "Закуски — тёплые и хрустящие дополнения к роллам и сетам.",
  "салаты": "Салаты — лёгкое дополнение к роллам и сетам.",
  "супы": "Супы — горячее и согревающее дополнение к заказу.",
  "горячие блюда": "Горячие блюда — сытный выбор, когда хочется не только роллов.",
  "сладкие роллы": "Сладкие роллы — десертная версия любимого блюда с необычной начинкой.",
  "онигири": "Онигири — рисовые треугольники с начинкой: удобный перекус, который легко взять с собой.",
  "сэндвич": "Сэндвичи — быстрый и сытный перекус к заказу.",
  "пицца": "Пицца — для тех, кто в компании выбирает не роллы.",
  "напитки": "Напитки, которые можно добавить к заказу.",
  "новинки": "Новинки — свежие позиции меню TOTOSUSHI, которые стоит попробовать первыми.",
  "хиты продаж": "Хиты продаж — блюда, которые гости TOTOSUSHI заказывают чаще всего.",
  "топпинги": "Топпинги и соусы — чтобы сделать вкус блюда ярче.",
  "шауроллы": "Шауроллы — сытные роллы в лепёшке, которые удобно есть на ходу.",
};

const ALL_DAYS = 7;
const WEEKDAYS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];

export const pluralRu = (count: number, one: string, few: string, many: string) => {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
};

export const categoryAbout = (title: string) => (
  CATEGORY_ABOUT[title.trim().toLocaleLowerCase("ru").replace(/ё/g, "е")]
  ?? `«${title}» — раздел меню TOTOSUSHI.`
);

const lowerFirst = (value: string) => value.charAt(0).toLocaleLowerCase("ru") + value.slice(1);

export const priceRange = (category: SeoMenuCategory) => {
  if (!category.products.length) return null;
  const min = Math.min(...category.products.map((product) => product.price));
  const max = Math.max(...category.products.map((product) => product.maxPrice));
  return { min, max };
};

export const categoryHeading = (category: SeoMenuCategory, catalog: SeoCatalog) => (
  `${category.title} с доставкой ${deliveryCitiesPhrase(catalog.regions)}`
);

export const categoryMetaDescription = (category: SeoMenuCategory, catalog: SeoCatalog) => {
  const cities = deliveryCitiesPhrase(catalog.regions);
  const range = priceRange(category);
  const count = category.products.length;
  const offer = range
    ? ` ${count} ${pluralRu(count, "позиция", "позиции", "позиций")} от ${formatSom(range.min)}.`
    : "";
  return `${category.title} с доставкой ${cities} от TOTOSUSHI.${offer} Состав, цены и заказ онлайн — доставка или самовывоз.`;
};

export const categoryExamples = (category: SeoMenuCategory, limit = 8) => {
  const names = category.products.slice(0, limit).map((product) => `«${product.name}»`);
  return category.products.length > limit ? `${names.join(", ")} и другие` : joinRussianList(names);
};

const workingDaysLabel = (days: number[]) => (
  days.length === ALL_DAYS || days.length === 0 ? "ежедневно" : `по дням: ${days.map((day) => WEEKDAYS[day]).join(", ")}`
);

export const deliveryHoursLabel = (region: SeoRegion) => {
  if (region.is24Hours) return `${workingDaysLabel(region.workingDays)}, круглосуточно`;
  if (!region.openTime || !region.closeTime) return "";
  return `${workingDaysLabel(region.workingDays)} с ${region.openTime} до ${region.closeTime}`;
};

const deliveryPriceLabel = (region: SeoRegion) => {
  if (region.deliveryFee === null) return "";
  if (region.deliveryFee === 0) return "бесплатно";
  return region.freeDeliveryThreshold
    ? `${formatSom(region.deliveryFee)}, при заказе от ${formatSom(region.freeDeliveryThreshold)} — бесплатно`
    : formatSom(region.deliveryFee);
};

/** One fact per city; with several cities each answer is prefixed with the city name. */
const perCity = (regions: SeoRegion[], fact: (region: SeoRegion) => string) => {
  const facts = regions.flatMap((region) => {
    const value = fact(region);
    return value ? [{ city: region.name, value }] : [];
  });
  if (!facts.length) return "";
  if (regions.length === 1) return facts[0].value;
  return facts.map(({ city, value }) => `${city}: ${value}`).join("; ");
};

const sentence = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const capitalized = trimmed.charAt(0).toLocaleUpperCase("ru") + trimmed.slice(1);
  return /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
};

export type SeoFact = { label: string; value: string };

export const regionFacts = (region: SeoRegion): SeoFact[] => [
  { label: "Часы доставки", value: deliveryHoursLabel(region) },
  { label: "Время доставки", value: region.estimatedDeliveryMinutes ? `в среднем около ${region.estimatedDeliveryMinutes} минут` : "" },
  { label: "Минимальный заказ", value: region.minimumOrderAmount ? formatSom(region.minimumOrderAmount) : "" },
  { label: "Стоимость доставки", value: deliveryPriceLabel(region) },
  { label: "Самовывоз", value: region.pickupAddresses.join("; ") },
].filter((fact) => fact.value);

export type SeoFaqItem = { question: string; answer: string };

export const buildFaq = (catalog: SeoCatalog): SeoFaqItem[] => {
  const { regions } = catalog;
  const cities = deliveryCitiesPhrase(regions);
  const items: SeoFaqItem[] = [];
  const add = (question: string, answer: string) => { if (answer) items.push({ question, answer: sentence(answer) }); };

  add("Как заказать суши и роллы в TOTOSUSHI?",
    `Выберите блюда в меню на сайте, добавьте их в корзину, укажите адрес доставки ${cities} или точку самовывоза и подтвердите номер телефона кодом из SMS. Заказать можно и в мобильном приложении TOTOSUSHI для Android`);
  add("Сколько стоит доставка?", perCity(regions, deliveryPriceLabel));
  add("Какой минимальный заказ?", perCity(regions, (region) => region.minimumOrderAmount ? formatSom(region.minimumOrderAmount) : ""));
  add("Когда работает доставка?", perCity(regions, deliveryHoursLabel));
  const time = perCity(regions, (region) => region.estimatedDeliveryMinutes ? `в среднем около ${region.estimatedDeliveryMinutes} минут` : "");
  add("Как быстро привезут заказ?", time ? `${time}. Точное время зависит от адреса и загруженности кухни` : "");
  const pickup = perCity(regions, (region) => region.pickupAddresses.join("; "));
  add("Можно ли забрать заказ самому?", pickup ? `Да, самовывоз: ${pickup}` : "");
  return items;
};

export const homeIntro = (catalog: SeoCatalog) => {
  const cities = deliveryCitiesPhrase(catalog.regions);
  const sections = catalog.categories.filter((category) => category.products.length > 0);
  const dishCount = sections.reduce((total, category) => total + category.products.length, 0);
  const sectionNames = sections.map((category) => lowerFirst(category.title));
  const sectionList = sectionNames.length > 8
    ? `${sectionNames.slice(0, 8).join(", ")} и другие разделы`
    : joinRussianList(sectionNames);
  const menuSummary = sections.length
    ? `В меню ${dishCount} ${pluralRu(dishCount, "блюдо", "блюда", "блюд")}: ${sectionList}.`
    : "В меню роллы, суши, сеты, закуски и горячие блюда.";
  return [
    `TOTOSUSHI — доставка суши и роллов ${cities}. ${menuSummary}`,
    "Цены, состав и фотографии блюд на сайте всегда актуальны. Выберите блюда, укажите адрес на карте или удобную точку самовывоза и оформите заказ онлайн за пару минут — без звонков и ожидания оператора.",
  ];
};
