import { BLOG_POSTS } from "@/const/data";
import { Post } from "@/types";
import { sanitizeContent } from "@/lib/sanitizeContent";

/** Clean editor-authored HTML (broken/whitespace hrefs) before it reaches the DOM. */
function sanitizePosts(posts: Post[]): Post[] {
  return posts.map((p) =>
    p.content ? { ...p, content: sanitizeContent(p.content) } : p
  );
}

/**
 * Turn a post title into a clean, URL-safe slug.
 * "Best Online Trading Course UAE!" -> "best-online-trading-course-uae"
 */
export function slugify(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const REVALIDATE = 300;

/**
 * Next.js will not keep a fetch() result over 2MB in its data cache. When a
 * response crosses that line, every revalidation fails to store and the site
 * keeps serving the last copy that did fit — indefinitely. That froze the blog
 * from 30 Nov to 5 Dec 2026 when the full post list reached 4.8MB.
 *
 * So the list is fetched as summaries (no `content`), and full content is only
 * fetched one post at a time. Warn well before the limit so growth is visible.
 */
const CACHE_WARN_BYTES = 1.5 * 1024 * 1024;
const warnedAt = new Map<string, number>();

async function fetchJson<T>(path: string): Promise<T | null> {
  const base = process.env.NEXT_PUBLIC_BACKEND_URL;
  if (!base) return null;
  try {
    const res = await fetch(`${base}${path}`, { next: { revalidate: REVALIDATE } });
    if (!res.ok) {
      console.error(`CMS ${path} responded ${res.status}`);
      return null;
    }
    const text = await res.text();
    const last = warnedAt.get(path) ?? 0;
    if (text.length > CACHE_WARN_BYTES && Date.now() - last > 10 * 60 * 1000) {
      warnedAt.set(path, Date.now());
      console.warn(
        `CMS ${path} returned ${(text.length / 1048576).toFixed(1)}MB; ` +
          "over 2MB Next.js stops caching it and the site serves stale posts."
      );
    }
    return JSON.parse(text) as T;
  } catch (e) {
    console.error(`CMS ${path} failed:`, e);
    return null;
  }
}

/**
 * Every post, for listings, sitemap, related links and nav. `content` is
 * omitted by the CMS (`?summary=1`), so callers must not rely on it — use
 * getBlogPostBySlug / getBlogPostById for a full post.
 *
 * Falls back to bundled BLOG_POSTS if the backend is unset or unreachable,
 * so SSR always has content.
 */
export async function getBlogPosts(): Promise<Post[]> {
  const data = await fetchJson<Post[]>("/api/blogs?summary=1");
  if (Array.isArray(data) && data.length) return sanitizePosts(data);
  return sanitizePosts(BLOG_POSTS);
}

/** One full post (with content) by CMS id. */
export async function getBlogPostById(id: string): Promise<Post | undefined> {
  const data = await fetchJson<Post>(`/api/blogs/${encodeURIComponent(id)}`);
  return data && data._id ? sanitizePosts([data])[0] : undefined;
}

/**
 * Stored slug wins; title-derived and exact-title lookups keep old links alive.
 * Returns the full post, content included.
 */
export async function getBlogPostBySlug(slug: string): Promise<Post | undefined> {
  const target = decodeURIComponent(slug);

  // Fast path: the CMS filters by stored slug. Filtering again here keeps this
  // correct against a CMS that ignores the parameter.
  const bySlug = await fetchJson<Post[]>(
    `/api/blogs?slug=${encodeURIComponent(target)}`
  );
  const hit = Array.isArray(bySlug) ? bySlug.find((p) => p.slug === target) : undefined;
  if (hit?.content) return sanitizePosts([hit])[0];

  const posts = await getBlogPosts();
  const match =
    posts.find((p) => p.slug === target) ||
    posts.find((p) => slugify(p.title) === target) ||
    posts.find((p) => p.title === target);
  if (!match) return undefined;
  if (match.content) return match; // bundled fallback posts carry content
  return getBlogPostById(match._id);
}

/**
 * Blog posts only. Guides carry `type: "guide"` and are served from /learn —
 * listing them here as well would put one piece of content on two indexable
 * URLs, which is the duplication the /learn section exists to avoid.
 *
 * Legacy records predate the field, so "missing" means "post".
 */
export async function getArticles(): Promise<Post[]> {
  return (await getBlogPosts()).filter((p) => p.type !== "guide");
}

/** Canonical URL path for a post. */
export function postPath(post: Pick<Post, "slug" | "title">): string {
  return `/blogs/${post.slug || slugify(post.title)}`;
}
