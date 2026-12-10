import type { Metadata } from "next";
import { InfoPage } from "../components/InfoPage";

export const metadata: Metadata = {
  title: "Работа",
  description: "Вакансии TOTOSUSHI в Бишкеке и Оше.",
  alternates: { canonical: "/jobs" },
};

export default function JobsPage() {
  return (
    <InfoPage title="Работа в TOTOSUSHI" action={{ label: "Отправить резюме", href: "mailto:naktasushi@gmail.com?subject=Работа%20в%20TOTOSUSHI" }}>
      <p>Мы развиваем кухни и доставку в Бишкеке и Оше и рады знакомству с поварами, курьерами, операторами и менеджерами.</p>
      <p>Напишите о себе, укажите город, желаемую роль и удобный телефон для связи. Актуальные условия и график обсудим лично.</p>
    </InfoPage>
  );
}
