import Link from "next/link";
import { categoryPath, deliveryCitiesPhrase, formatSom, type SeoCatalog, type SeoMenuCategory } from "../lib/seo";
import {
  categoryAbout,
  categoryExamples,
  categoryHeading,
  homeIntro,
  pluralRu,
  priceRange,
  regionFacts,
  type SeoFaqItem,
} from "../lib/seo-copy";

/** Server-rendered Russian copy shown under the menu; search engines read it without running scripts. */

function MenuLinks({ categories, label }: { categories: SeoMenuCategory[]; label: string }) {
  if (!categories.length) return null;
  return (
    <nav aria-label={label}>
      {categories.map((category) => (
        <Link key={category.slug} href={categoryPath(category.slug)}>{category.title}</Link>
      ))}
    </nav>
  );
}

function Faq({ items }: { items: SeoFaqItem[] }) {
  if (!items.length) return null;
  return (
    <div className="seo-faq">
      <h3>Частые вопросы</h3>
      {items.map((item) => (
        <details key={item.question}>
          <summary>{item.question}</summary>
          <p>{item.answer}</p>
        </details>
      ))}
    </div>
  );
}

export function HomeSeoContent({ catalog, faq }: { catalog: SeoCatalog; faq: SeoFaqItem[] }) {
  const sections = catalog.categories.filter((category) => category.products.length > 0);
  const regions = catalog.regions.filter((region) => regionFacts(region).length > 0);

  return (
    <>
      <h2 id="seo-intro-title">{`Доставка суши и роллов ${deliveryCitiesPhrase(catalog.regions)} — TOTOSUSHI`}</h2>
      {homeIntro(catalog).map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      <MenuLinks categories={sections} label="Разделы меню" />
      {regions.length ? (
        <div className="seo-facts">
          {regions.map((region) => (
            <section key={region.slug} aria-label={`Условия доставки: ${region.name}`}>
              <h3>Доставка — {region.name}</h3>
              <dl>
                {regionFacts(region).map((fact) => (
                  <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      ) : null}
      <Faq items={faq} />
    </>
  );
}

export function CategorySeoContent({ category, catalog }: { category: SeoMenuCategory; catalog: SeoCatalog }) {
  const cities = deliveryCitiesPhrase(catalog.regions);
  const range = priceRange(category);
  const count = category.products.length;
  const minutes = catalog.regions.find((region) => region.estimatedDeliveryMinutes)?.estimatedDeliveryMinutes;
  const otherSections = catalog.categories.filter((candidate) => candidate.slug !== category.slug && candidate.products.length > 0);

  return (
    <>
      <h2 id="seo-intro-title">{categoryHeading(category, catalog)}</h2>
      <p>{categoryAbout(category.title)}</p>
      {range ? (
        <p>
          В разделе {count} {pluralRu(count, "позиция", "позиции", "позиций")}
          {range.min === range.max ? `, цена ${formatSom(range.min)}` : `, цены от ${formatSom(range.min)} до ${formatSom(range.max)}`}.
          {" "}Например: {categoryExamples(category)}.
        </p>
      ) : (
        <p>Сейчас в этом разделе нет блюд — загляните в другие разделы меню.</p>
      )}
      <p>
        Закажите онлайн в TOTOSUSHI: добавьте блюда в корзину, укажите адрес доставки {cities} или выберите самовывоз.
        {minutes ? ` Доставка занимает в среднем около ${minutes} минут.` : ""}
      </p>
      <MenuLinks categories={otherSections} label="Другие разделы меню" />
    </>
  );
}
