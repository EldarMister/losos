import type { Metadata } from "next";
import { InfoPage } from "../components/InfoPage";
import { deliveryCitiesPhrase, getSeoCatalog } from "../lib/seo";

// Cities come from the admin panel; refresh the static page hourly.
export const revalidate = 3_600;

export async function generateMetadata(): Promise<Metadata> {
  const { regions } = await getSeoCatalog();
  return {
    title: "О нас",
    description: `О TOTOSUSHI: доставка суши, роллов, сетов и горячих блюд ${deliveryCitiesPhrase(regions)}.`,
    alternates: { canonical: "/about" },
  };
}

export default async function AboutPage() {
  const { regions } = await getSeoCatalog();
  return (
    <InfoPage title="О TOTOSUSHI" action={{ label: "Выбрать блюда", href: "/" }}>
      <p>TOTOSUSHI — доставка роллов, суши, сетов и горячих блюд {deliveryCitiesPhrase(regions)}.</p>
      <h2>Что для нас важно</h2>
      <ul>
        <li>свежие продукты и понятный состав каждого блюда;</li>
        <li>одинаковые цены и доступность в приложении и на сайте;</li>
        <li>аккуратная сборка и прозрачный статус заказа;</li>
        <li>поддержка, которая отвечает за результат.</li>
      </ul>
    </InfoPage>
  );
}
