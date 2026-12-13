import type { Metadata } from "next";
import { GoogleAnalytics } from "./components/GoogleAnalytics";
import { deliveryCitiesPhrase, getSeoCatalog, getSiteUrl } from "./lib/seo";
import "./globals.css";

const siteName = "TOTOSUSHI";
const googleAnalyticsId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

export async function generateMetadata(): Promise<Metadata> {
  const metadataBase = getSiteUrl();
  const catalog = await getSeoCatalog();
  const cities = deliveryCitiesPhrase(catalog.regions);
  const title = `Доставка суши и роллов ${cities} | ${siteName}`;
  const description =
    `Закажите суши, роллы, сеты и горячие роллы с доставкой ${cities} в TOTOSUSHI. Актуальное меню и цены, заказ онлайн, доставка или самовывоз.`;
  const cityKeywords = catalog.regions.flatMap(({ name }) => [
    `доставка суши ${name}`,
    `доставка роллов ${name}`,
    `суши ${name}`,
    `роллы ${name}`,
    `TOTOSUSHI ${name}`,
  ]);
  // Search Console and Yandex Webmaster codes for the current domain, set in the hosting variables.
  const google = process.env.GOOGLE_SITE_VERIFICATION?.trim();
  const yandex = process.env.YANDEX_VERIFICATION?.trim();

  return {
    metadataBase,
    title: {
      default: title,
      template: `%s | ${siteName}`,
    },
    description,
    applicationName: siteName,
    keywords: [
      "TOTOSUSHI",
      "Toto Sushi",
      "Тото суши",
      "Тотосуши",
      ...cityKeywords,
      "доставка суши",
      "доставка роллов",
      "заказать суши",
      "заказать роллы",
      "сеты роллов",
      "горячие роллы",
    ],
    ...(google || yandex ? {
      verification: {
        ...(google ? { google } : {}),
        ...(yandex ? { yandex } : {}),
      },
    } : {}),
    authors: [{ name: siteName }],
    creator: siteName,
    publisher: siteName,
    icons: {
      icon: [{ url: "/totosushi-icon.png", type: "image/png", sizes: "512x512" }],
      shortcut: "/totosushi-icon.png",
      apple: [{ url: "/totosushi-apple-icon.png", sizes: "180x180" }],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
    openGraph: {
      title,
      description,
      type: "website",
      url: "/",
      siteName,
      locale: "ru_KG",
      images: [{
        url: "/og-social-v2.png",
        width: 1200,
        height: 630,
        alt: "TOTOSUSHI — доставка суши и роллов",
      }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/og-social-v2.png"],
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body>
        <GoogleAnalytics measurementId={googleAnalyticsId} />
        {children}
      </body>
    </html>
  );
}
