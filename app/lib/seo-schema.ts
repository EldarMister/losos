import { absoluteUrl, categoryPath, type SeoCatalog, type SeoMenuCategory, type SeoProduct, type SeoRegion } from "./seo";
import type { SeoFaqItem } from "./seo-copy";

/** schema.org nodes shared by the home and category pages. */

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const schemaIds = () => {
  const home = absoluteUrl("/");
  return {
    home,
    organization: `${home}#organization`,
    website: `${home}#website`,
    restaurant: `${home}#restaurant`,
    menu: `${home}#menu`,
    faq: `${home}#faq`,
  };
};

const menuItem = (product: SeoProduct) => ({
  "@type": "MenuItem",
  name: product.name,
  ...(product.description ? { description: product.description } : {}),
  ...(product.image ? { image: product.image } : {}),
  offers: product.price === product.maxPrice
    ? { "@type": "Offer", price: product.price, priceCurrency: "KGS" }
    : { "@type": "AggregateOffer", lowPrice: product.price, highPrice: product.maxPrice, priceCurrency: "KGS" },
});

export const menuSectionNode = (category: SeoMenuCategory) => ({
  "@type": "MenuSection",
  "@id": `${absoluteUrl(categoryPath(category.slug))}#menu-section`,
  name: category.title,
  url: absoluteUrl(categoryPath(category.slug)),
  hasMenuItem: category.products.map(menuItem),
});

export const menuNode = (catalog: SeoCatalog) => ({
  "@type": "Menu",
  "@id": schemaIds().menu,
  name: "Меню TOTOSUSHI",
  url: schemaIds().home,
  inLanguage: "ru-KG",
  hasMenuSection: catalog.categories.filter((category) => category.products.length > 0).map(menuSectionNode),
});

const openingHours = (region: SeoRegion) => {
  const days = (region.workingDays.length ? region.workingDays : [0, 1, 2, 3, 4, 5, 6]).map((day) => DAY_NAMES[day]);
  if (region.is24Hours) return [{ "@type": "OpeningHoursSpecification", dayOfWeek: days, opens: "00:00", closes: "23:59" }];
  if (!region.openTime || !region.closeTime) return [];
  return [{ "@type": "OpeningHoursSpecification", dayOfWeek: days, opens: region.openTime, closes: region.closeTime }];
};

export const restaurantNode = (
  catalog: SeoCatalog,
  contacts: { phone: string; email: string; address: string; instagramUrl: string },
) => {
  const ids = schemaIds();
  const products = catalog.categories.flatMap((category) => category.products);
  const pickupRegion = catalog.regions.find((region) => region.pickupAddresses.length > 0);
  const address = pickupRegion
    ? { streetAddress: pickupRegion.pickupAddresses[0], addressLocality: pickupRegion.name }
    : contacts.address ? { streetAddress: contacts.address } : null;
  // Opening hours are published only when they are unambiguous (one city).
  const hours = catalog.regions.length === 1 ? openingHours(catalog.regions[0]) : [];

  return {
    "@type": "Restaurant",
    "@id": ids.restaurant,
    name: "TOTOSUSHI",
    url: ids.home,
    image: absoluteUrl("/og-social-v2.png"),
    logo: absoluteUrl("/totosushi-logo.png"),
    ...(contacts.phone ? { telephone: contacts.phone } : {}),
    ...(contacts.email ? { email: contacts.email } : {}),
    servesCuisine: ["Японская кухня", "Суши", "Роллы"],
    ...(products.length ? {
      priceRange: `${Math.min(...products.map((product) => product.price))}–${Math.max(...products.map((product) => product.maxPrice))} KGS`,
    } : {}),
    currenciesAccepted: "KGS",
    acceptsReservations: false,
    ...(address ? { address: { "@type": "PostalAddress", ...address, addressCountry: "KG" } } : {}),
    areaServed: catalog.regions.map((region) => ({ "@type": "City", name: region.name })),
    ...(hours.length ? { openingHoursSpecification: hours } : {}),
    ...(contacts.instagramUrl ? { sameAs: [contacts.instagramUrl] } : {}),
    hasMenu: { "@id": ids.menu },
    parentOrganization: { "@id": ids.organization },
  };
};

export const faqNode = (faq: SeoFaqItem[]) => ({
  "@type": "FAQPage",
  "@id": schemaIds().faq,
  inLanguage: "ru-KG",
  mainEntity: faq.map((item) => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: { "@type": "Answer", text: item.answer },
  })),
});
