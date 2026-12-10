import type { Metadata } from "next";
import { JsonLd } from "./components/JsonLd";
import { Storefront } from "./components/Storefront";
import { absoluteUrl } from "./lib/seo";
import { contactPhoneHref, SITE_OPERATOR_NAME } from "./lib/site-settings";
import { getSiteContacts } from "./lib/site-settings-server";

export const metadata: Metadata = {
  title: "Доставка суши и роллов в Бишкеке и Оше",
  description:
    "Закажите свежие суши, роллы, сеты, поке и горячие блюда с доставкой в Бишкеке и Оше. Выберите блюда в меню и оформите заказ онлайн.",
  alternates: {
    canonical: "/",
    languages: { "ru-KG": "/" },
  },
};

export default async function Home() {
  const contacts = await getSiteContacts();
  const organizationId = `${absoluteUrl("/")}#organization`;
  const websiteId = `${absoluteUrl("/")}#website`;

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "@id": organizationId,
              name: "TOTOSUSHI",
              alternateName: ["Toto Sushi", "TOTO SUSHI", "Тото суши"],
              legalName: SITE_OPERATOR_NAME,
              url: absoluteUrl("/"),
              logo: absoluteUrl("/totosushi-logo.png"),
              image: absoluteUrl("/og-social-v2.png"),
              email: contacts.email,
              telephone: contactPhoneHref(contacts.phone).slice(4),
              areaServed: [
                { "@type": "City", name: "Бишкек" },
                { "@type": "City", name: "Ош" },
              ],
            },
            {
              "@type": "WebSite",
              "@id": websiteId,
              url: absoluteUrl("/"),
              name: "TOTOSUSHI",
              alternateName: ["Toto Sushi", "TOTO SUSHI", "Тото суши"],
              description: metadata.description,
              inLanguage: "ru-KG",
              publisher: { "@id": organizationId },
            },
            {
              "@type": "WebPage",
              "@id": `${absoluteUrl("/")}#webpage`,
              url: absoluteUrl("/"),
              name: metadata.title,
              description: metadata.description,
              inLanguage: "ru-KG",
              isPartOf: { "@id": websiteId },
              about: { "@id": organizationId },
            },
          ],
        }}
      />
      <Storefront />
    </>
  );
}
