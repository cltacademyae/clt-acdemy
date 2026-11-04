import type { MetadataRoute } from "next";
import { SITE } from "@/const/seo";
import { getArticles, postPath } from "@/lib/getBlogPosts";
import { guidePath, indexableGuides } from "@/lib/getGuides";
import { courseSlugs, serviceSlugs } from "@/lib/catalog";
import { activeCategories } from "@/lib/categories";
import { COMMERCIAL_PAGES } from "@/const/commercial";
import { pageCount } from "@/lib/pagination";

/** Served at /sitemap.xml. Static routes + dynamic blog posts. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const routes: {
    path: string;
    priority: number;
    changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
  }[] = [
    { path: "/", priority: 1.0, changeFrequency: "weekly" },
    { path: "/about", priority: 0.8, changeFrequency: "monthly" },
    { path: "/courses", priority: 0.9, changeFrequency: "weekly" },
    // { path: "/team", priority: 0.7, changeFrequency: "monthly" }, // hidden for now
    { path: "/addons", priority: 0.7, changeFrequency: "monthly" },
    { path: "/gallery", priority: 0.6, changeFrequency: "monthly" },
    { path: "/contact", priority: 0.7, changeFrequency: "yearly" },
    { path: "/blogs", priority: 0.6, changeFrequency: "weekly" },
    { path: "/press", priority: 0.7, changeFrequency: "monthly" },
    { path: "/disclaimer", priority: 0.3, changeFrequency: "yearly" },
    { path: "/privacy-policy", priority: 0.3, changeFrequency: "yearly" },
    { path: "/terms-and-conditions", priority: 0.3, changeFrequency: "yearly" },
    ...courseSlugs.map((slug) => ({
      path: `/courses/${slug}`,
      priority: 0.9,
      changeFrequency: "monthly" as const,
    })),
    ...serviceSlugs.map((slug) => ({
      path: `/services/${slug}`,
      priority: 0.6,
      changeFrequency: "monthly" as const,
    })),
  ];

  const lastModified = new Date();

  const staticEntries: MetadataRoute.Sitemap = routes.map((r) => ({
    url: `${SITE.url}${r.path === "/" ? "" : r.path}`,
    lastModified,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
  }));

  // Never advertise a URL we have told Google to ignore. Guides are excluded
  // here and listed separately below — they are served from /learn, not /blogs.
  const posts = (await getArticles()).filter((p) => !p.seo?.noindex);

  // Placeholder scaffolding is filtered out by indexableGuides(), so /learn and
  // its children only appear once real content exists.
  const guides = await indexableGuides();
  const guideEntries: MetadataRoute.Sitemap = guides.map((g) => ({
    url: `${SITE.url}${guidePath(g.slug)}`,
    lastModified: g.updatedAt || g.createdAt || lastModified,
    changeFrequency: "monthly",
    priority: 0.8,
  }));
  const learnEntries: MetadataRoute.Sitemap = guides.length
    ? [
        {
          url: `${SITE.url}/learn`,
          lastModified,
          changeFrequency: "monthly" as const,
          priority: 0.8,
        },
      ]
    : [];

  // Only pages marketing has signed off; the rest are noindex meanwhile.
  const commercialEntries: MetadataRoute.Sitemap = COMMERCIAL_PAGES.filter(
    (p) => p.indexable
  ).map((p) => ({
    url: `${SITE.url}/${p.slug}`,
    lastModified,
    changeFrequency: "monthly",
    priority: 0.9,
  }));

  // Paginated listing pages, 2..n. Page 1 is /blogs, already in `routes`.
  const paginationEntries: MetadataRoute.Sitemap = Array.from(
    { length: Math.max(0, pageCount(posts.length) - 1) },
    (_, i) => ({
      url: `${SITE.url}/blogs/page/${i + 2}`,
      lastModified,
      changeFrequency: "weekly" as const,
      priority: 0.4,
    })
  );

  const categoryEntries: MetadataRoute.Sitemap = activeCategories(posts).map((c) => ({
    url: `${SITE.url}/blogs/category/${c.slug}`,
    lastModified,
    changeFrequency: "weekly",
    priority: 0.6,
  }));
  const postEntries: MetadataRoute.Sitemap = posts.map((p) => ({
    url: `${SITE.url}${postPath(p)}`,
    lastModified: p.updatedAt || p.createdAt || lastModified,
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  return [
    ...staticEntries,
    ...learnEntries,
    ...guideEntries,
    ...commercialEntries,
    ...paginationEntries,
    ...categoryEntries,
    ...postEntries,
  ];
}
