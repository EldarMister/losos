import type { Metadata } from "next";
import { InfoPage } from "../components/InfoPage";
import { deliveryCitiesPhrase, getSeoCatalog } from "../lib/seo";

// Cities come from the admin panel; refresh the static page hourly.
export const revalidate = 3_600;

export async function generateMetadata(): Promise<Metadata> {
  const { regions } = await getSeoCatalog();
  return {
    title: "Работа",
    description: `Вакансии TOTOSUSHI ${deliveryCitiesPhrase(regions)}: повара, курьеры, операторы и менеджеры.`,
    alternates: { canonical: "/jobs" },
  };
}

export default async function JobsPage() {
  const { regions } = await getSeoCatalog();
  return (
    <InfoPage title="Работа в TOTOSUSHI" action={{ label: "Отправить резюме", href: "mailto:naktasushi@gmail.com?subject=Работа%20в%20TOTOSUSHI" }}>
      <p>Мы развиваем кухню и доставку {deliveryCitiesPhrase(regions)} и рады знакомству с поварами, курьерами, операторами и менеджерами.</p>
      <p>Напишите о себе, укажите город, желаемую роль и удобный телефон для связи. Актуальные условия и график обсудим лично.</p>
    </InfoPage>
  );
}
