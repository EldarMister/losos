import type { Metadata } from "next";
import { JsonLd } from "../../components/JsonLd";
import { CategorySeoContent } from "../../components/SeoSections";
import { Storefront } from "../../components/Storefront";
import { absoluteUrl, categoryPath, getSeoCatalog, getSeoCategory } from "../../lib/seo";
import { categoryHeading, categoryMetaDescription } from "../../lib/seo-copy";
import { menuSectionNode, schemaIds } from "../../lib/seo-schema";

type CategoryPageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const [category, catalog] = await Promise.all([getSeoCategory(slug), getSeoCatalog()]);

  if (!category) {
    return {
      title: "Категория меню",
      robots: { index: false, follow: true },
    };
  }

  const title = categoryHeading(category, catalog);
  const description = categoryMetaDescription(category, catalog);
  const canonicalPath = categoryPath(category.slug);
  // An empty section is a thin page: keep it reachable but out of the index.
  const indexable = !catalog.live || category.products.length > 0;

  return {
    title,
    description,
    ...(indexable ? {} : { robots: { index: false, follow: true } }),
    alternates: {
      canonical: canonicalPath,
      languages: { "ru-KG": canonicalPath },
    },
    openGraph: {
      title: `${title} | TOTOSUSHI`,
      description,
      type: "website",
      url: canonicalPath,
      siteName: "TOTOSUSHI",
      locale: "ru_KG",
      images: [{
        url: "/og-social-v2.png",
        width: 1200,
        height: 630,
        alt: `${category.title} — TOTOSUSHI`,
      }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | TOTOSUSHI`,
      description,
      images: ["/og-social-v2.png"],
    },
  };
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { slug } = await params;
  const [category, catalog] = await Promise.all([getSeoCategory(slug), getSeoCatalog()]);
  const url = category ? absoluteUrl(categoryPath(category.slug)) : "";

  return (
    <>
      {category ? (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "CollectionPage",
                "@id": `${url}#webpage`,
                url,
                name: categoryHeading(category, catalog),
                description: categoryMetaDescription(category, catalog),
                inLanguage: "ru-KG",
                isPartOf: { "@id": schemaIds().website },
                about: { "@id": schemaIds().restaurant },
                ...(category.products.length ? { mainEntity: { "@id": `${url}#menu-section` } } : {}),
              },
              {
                "@type": "BreadcrumbList",
                itemListElement: [
                  {
                    "@type": "ListItem",
                    position: 1,
                    name: "Меню",
                    item: absoluteUrl("/"),
                  },
                  {
                    "@type": "ListItem",
                    position: 2,
                    name: category.title,
                    item: url,
                  },
                ],
              },
              ...(category.products.length ? [menuSectionNode(category)] : []),
            ],
          }}
        />
      ) : null}
      <Storefront
        categorySlug={slug}
        seoContent={category ? <CategorySeoContent category={category} catalog={catalog} /> : undefined}
      />
    </>
  );
}
