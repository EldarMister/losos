import type { Metadata } from "next";
import { JsonLd } from "./components/JsonLd";
import { HomeSeoContent } from "./components/SeoSections";
import { Storefront } from "./components/Storefront";
import { absoluteUrl, deliveryCitiesPhrase, getSeoCatalog } from "./lib/seo";
import { buildFaq } from "./lib/seo-copy";
import { faqNode, menuNode, restaurantNode, schemaIds } from "./lib/seo-schema";
import { contactPhoneHref, instagramHref, SITE_OPERATOR_NAME } from "./lib/site-settings";
import { getSiteContacts } from "./lib/site-settings-server";

const homeTitle = (cities: string) => `Доставка суши и роллов ${cities}`;
const homeDescription = (cities: string) =>
  `Доставка суши и роллов ${cities} от TOTOSUSHI: роллы, сеты, суши, горячие роллы и закуски. Актуальные цены и состав, заказ онлайн за пару минут, доставка или самовывоз.`;

export async function generateMetadata(): Promise<Metadata> {
  const catalog = await getSeoCatalog();
  const cities = deliveryCitiesPhrase(catalog.regions);

  return {
    // The layout's "%s | TOTOSUSHI" template does not apply to the page in its own segment.
    title: { absolute: `${homeTitle(cities)} | TOTOSUSHI` },
    description: homeDescription(cities),
    alternates: {
      canonical: "/",
      languages: { "ru-KG": "/" },
    },
  };
}

export default async function Home() {
  const [contacts, catalog] = await Promise.all([getSiteContacts(), getSeoCatalog()]);
  const cities = deliveryCitiesPhrase(catalog.regions);
  const faq = buildFaq(catalog);
  const ids = schemaIds();
  const telephone = contactPhoneHref(contacts.phone).slice(4);

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "@id": ids.organization,
              name: "TOTOSUSHI",
              alternateName: ["Toto Sushi", "TOTO SUSHI", "Тото суши"],
              legalName: SITE_OPERATOR_NAME,
              url: ids.home,
              logo: absoluteUrl("/totosushi-logo.png"),
              image: absoluteUrl("/og-social-v2.png"),
              email: contacts.email,
              telephone,
              ...(contacts.instagram ? { sameAs: [instagramHref(contacts.instagram)] } : {}),
              areaServed: catalog.regions.map((region) => ({ "@type": "City", name: region.name })),
            },
            {
              "@type": "WebSite",
              "@id": ids.website,
              url: ids.home,
              name: "TOTOSUSHI",
              alternateName: ["Toto Sushi", "TOTO SUSHI", "Тото суши"],
              description: homeDescription(cities),
              inLanguage: "ru-KG",
              publisher: { "@id": ids.organization },
            },
            {
              "@type": "WebPage",
              "@id": `${ids.home}#webpage`,
              url: ids.home,
              name: homeTitle(cities),
              description: homeDescription(cities),
              inLanguage: "ru-KG",
              isPartOf: { "@id": ids.website },
              about: { "@id": ids.restaurant },
              mainEntity: { "@id": ids.menu },
            },
            restaurantNode(catalog, {
              phone: telephone,
              email: contacts.email,
              address: contacts.address,
              instagramUrl: contacts.instagram ? instagramHref(contacts.instagram) : "",
            }),
            ...(catalog.live ? [menuNode(catalog)] : []),
            ...(faq.length ? [faqNode(faq)] : []),
          ],
        }}
      />
      <Storefront seoContent={<HomeSeoContent catalog={catalog} faq={faq} />} />
    </>
  );
}
