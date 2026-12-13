import type { MetadataRoute } from "next";
import { absoluteUrl, categoryPath, getSeoCategories } from "./lib/seo";

export const revalidate = 3_600;
// Date of the last edit of the static documents; menu pages change with the catalog and carry no date.
const documentsModified = new Date("2026-12-11T00:00:00+06:00");

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const categories = await getSeoCategories();

  return [
    {
      url: absoluteUrl("/"),
      changeFrequency: "daily",
      priority: 1,
    },
    ...categories.map((category) => ({
      url: absoluteUrl(categoryPath(category.slug)),
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
    ...[
      ["/about", 0.5],
      ["/support", 0.5],
      ["/jobs", 0.4],
      ["/legal", 0.3],
      ["/privacy", 0.3],
      ["/terms", 0.3],
      ["/delete-account", 0.2],
    ].map(([path, priority]) => ({
      url: absoluteUrl(path as string),
      lastModified: documentsModified,
      changeFrequency: "monthly" as const,
      priority: priority as number,
    })),
  ];
}
