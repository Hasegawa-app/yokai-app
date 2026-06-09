"use client";

import { useEffect, useMemo, useState } from "react";

type WikiSummary = {
  title: string;
  extract: string;
  pageUrl: string;
  thumbnail?: string;
};

type SavedItem = {
  title: string;
  extract: string;
  pageUrl: string;
  savedAt: string;
};

type LinkItem = {
  title: string;
};

type CategoryItem = {
  title: string;
};

const STORAGE_KEY = "yokai-trail-saved-v1";

const YOKAI_HINT_WORDS = [
  "妖怪",
  "怪異",
  "怪談",
  "民俗",
  "伝承",
  "伝説",
  "神話",
  "信仰",
  "霊",
  "鬼",
  "河童",
  "天狗",
  "狐",
  "狸",
  "水木しげる",
  "柳田國男",
  "遠野物語",
];

function loadSavedItems(): SavedItem[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as SavedItem[];
  } catch {
    return [];
  }
}

function saveSavedItems(items: SavedItem[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

function isYokaiLike(title: string) {
  return YOKAI_HINT_WORDS.some((word) => title.includes(word));
}

function sortYokaiLikeFirst(items: LinkItem[]) {
  return [...items].sort((a, b) => {
    const ay = isYokaiLike(a.title) ? 1 : 0;
    const by = isYokaiLike(b.title) ? 1 : 0;

    if (ay !== by) return by - ay;
    return a.title.localeCompare(b.title, "ja");
  });
}

function normalizeCategoryTitle(title: string) {
  return title.replace(/^Category:/, "");
}

async function fetchWikiSummary(title: string): Promise<WikiSummary> {
  const encoded = encodeURIComponent(title);
  const res = await fetch(
    `https://ja.wikipedia.org/api/rest_v1/page/summary/${encoded}`
  );

  if (!res.ok) {
    throw new Error("記事概要を取得できませんでした");
  }

  const data = await res.json();

  if (data.type === "disambiguation") {
    return {
      title: data.title,
      extract:
        data.extract ||
        "このページは曖昧さ回避ページです。候補から近そうな記事を選んでください。",
      pageUrl: data.content_urls?.desktop?.page ?? "",
      thumbnail: data.thumbnail?.source,
    };
  }

  return {
    title: data.title,
    extract: data.extract || "概要が見つかりませんでした。",
    pageUrl: data.content_urls?.desktop?.page ?? "",
    thumbnail: data.thumbnail?.source,
  };
}

async function fetchLinks(title: string): Promise<LinkItem[]> {
  const params = new URLSearchParams({
    action: "query",
    prop: "links",
    titles: title,
    pllimit: "50",
    format: "json",
    origin: "*",
  });

  const res = await fetch(`https://ja.wikipedia.org/w/api.php?${params}`);
  if (!res.ok) throw new Error("リンク先を取得できませんでした");

  const data = await res.json();
  const pages = data.query?.pages ?? {};
  const page = Object.values(pages)[0] as any;
  const links = page?.links ?? [];

  return links
    .filter((link: any) => link.ns === 0)
    .map((link: any) => ({ title: link.title }));
}

async function fetchBacklinks(title: string): Promise<LinkItem[]> {
  const params = new URLSearchParams({
    action: "query",
    list: "backlinks",
    bltitle: title,
    bllimit: "50",
    blnamespace: "0",
    format: "json",
    origin: "*",
  });

  const res = await fetch(`https://ja.wikipedia.org/w/api.php?${params}`);
  if (!res.ok) throw new Error("被リンクを取得できませんでした");

  const data = await res.json();
  const backlinks = data.query?.backlinks ?? [];

  return backlinks.map((item: any) => ({ title: item.title }));
}

async function fetchCategories(title: string): Promise<CategoryItem[]> {
  const params = new URLSearchParams({
    action: "query",
    prop: "categories",
    titles: title,
    cllimit: "50",
    format: "json",
    origin: "*",
  });

  const res = await fetch(`https://ja.wikipedia.org/w/api.php?${params}`);
  if (!res.ok) throw new Error("カテゴリを取得できませんでした");

  const data = await res.json();
  const pages = data.query?.pages ?? {};
  const page = Object.values(pages)[0] as any;
  const categories = page?.categories ?? [];

  return categories.map((category: any) => ({
    title: normalizeCategoryTitle(category.title),
  }));
}

export default function Home() {
  const [query, setQuery] = useState("河童");
  const [currentTitle, setCurrentTitle] = useState("");
  const [summary, setSummary] = useState<WikiSummary | null>(null);
  const [links, setLinks] = useState<LinkItem[]>([]);
  const [backlinks, setBacklinks] = useState<LinkItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [savedItems, setSavedItems] = useState<SavedItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setSavedItems(loadSavedItems());
  }, []);

  const yokaiLikeLinks = useMemo(() => sortYokaiLikeFirst(links), [links]);
  const yokaiLikeBacklinks = useMemo(
    () => sortYokaiLikeFirst(backlinks),
    [backlinks]
  );

  async function handleSearch(title?: string) {
    const target = (title ?? query).trim();
    if (!target) return;

    setLoading(true);
    setMessage("");
    setCurrentTitle(target);

    try {
      const [summaryData, linksData, backlinksData, categoriesData] =
        await Promise.all([
          fetchWikiSummary(target),
          fetchLinks(target),
          fetchBacklinks(target),
          fetchCategories(target),
        ]);

      setSummary(summaryData);
      setLinks(linksData);
      setBacklinks(backlinksData);
      setCategories(categoriesData);
      setQuery(summaryData.title);
    } catch (error) {
      setSummary(null);
      setLinks([]);
      setBacklinks([]);
      setCategories([]);
      setMessage("取得に失敗しました。記事名を変えて試してください。");
    } finally {
      setLoading(false);
    }
  }

  function handleSaveCurrent() {
    if (!summary) return;

    const newItem: SavedItem = {
      title: summary.title,
      extract: summary.extract,
      pageUrl: summary.pageUrl,
      savedAt: new Date().toISOString(),
    };

    const withoutSame = savedItems.filter((item) => item.title !== summary.title);
    const updated = [newItem, ...withoutSame];

    setSavedItems(updated);
    saveSavedItems(updated);
    setMessage("保存しました");
    setTimeout(() => setMessage(""), 1600);
  }

  function handleDeleteSaved(title: string) {
    const updated = savedItems.filter((item) => item.title !== title);
    setSavedItems(updated);
    saveSavedItems(updated);
  }

  function handleTrail(title: string) {
    setQuery(title);
    handleSearch(title);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <main className="min-h-screen bg-amber-50 text-stone-900 px-4 py-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="space-y-2">
          <div className="inline-flex rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
            Wikipedia探索
          </div>

          <h1 className="text-3xl font-bold tracking-tight">
            妖怪芋づる帖
          </h1>

          <p className="text-sm leading-6 text-stone-600">
            妖怪・怪異・民俗系の記事を起点に、リンク先と被リンクから芋づる式に掘る。
          </p>
        </header>

        <section className="rounded-3xl bg-white p-4 border border-amber-100 shadow-sm space-y-4">
          <div className="flex gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSearch();
              }}
              placeholder="例：河童、天狗、遠野物語、柳田國男"
              className="min-w-0 flex-1 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm outline-none focus:border-amber-400"
            />

            <button
              onClick={() => handleSearch()}
              disabled={loading}
              className="rounded-2xl bg-amber-500 text-white px-4 py-3 text-sm font-bold shadow-sm disabled:opacity-50"
            >
              {loading ? "探索中" : "探す"}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {["河童", "天狗", "鬼", "付喪神", "遠野物語", "水木しげる"].map(
              (word) => (
                <button
                  key={word}
                  onClick={() => handleTrail(word)}
                  className="rounded-full bg-amber-100 text-amber-800 px-3 py-1 text-xs font-semibold border border-amber-200"
                >
                  {word}
                </button>
              )
            )}
          </div>

          {message && (
            <p className="rounded-2xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-800">
              {message}
            </p>
          )}
        </section>

        {summary && (
          <section className="rounded-3xl bg-white p-4 border border-amber-100 shadow-sm space-y-4">
            <div className="flex gap-4">
              {summary.thumbnail && (
                <img
                  src={summary.thumbnail}
                  alt={summary.title}
                  className="h-24 w-24 rounded-2xl object-cover border border-amber-100"
                />
              )}

              <div className="min-w-0 flex-1 space-y-2">
                <div className="text-xs text-stone-500">
                  起点記事：{currentTitle}
                </div>

                <h2 className="text-2xl font-bold">{summary.title}</h2>

                <p className="text-sm leading-6 text-stone-700">
                  {summary.extract}
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={handleSaveCurrent}
                className="flex-1 rounded-2xl bg-amber-500 text-white py-3 text-sm font-bold shadow-sm"
              >
                このページを保存
              </button>

              {summary.pageUrl && (
                <a
                  href={summary.pageUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-2xl bg-white text-stone-700 px-4 py-3 text-sm font-bold border border-amber-200"
                >
                  Wikipedia
                </a>
              )}
            </div>
          </section>
        )}

        <section className="grid gap-4 md:grid-cols-2">
          <article className="rounded-3xl bg-white p-4 border border-amber-100 shadow-sm space-y-3">
            <div>
              <h2 className="text-lg font-bold">リンク先</h2>
              <p className="text-xs text-stone-500">
                この記事から飛べる記事。妖怪っぽい候補を上に寄せています。
              </p>
            </div>

            {yokaiLikeLinks.length === 0 ? (
              <p className="text-sm text-stone-400">まだ候補がありません。</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {yokaiLikeLinks.map((item) => (
                  <button
                    key={item.title}
                    onClick={() => handleTrail(item.title)}
                    className={`rounded-full px-3 py-1 text-xs border ${
                      isYokaiLike(item.title)
                        ? "bg-violet-100 text-violet-800 border-violet-200"
                        : "bg-stone-100 text-stone-700 border-stone-200"
                    }`}
                  >
                    {item.title}
                  </button>
                ))}
              </div>
            )}
          </article>

          <article className="rounded-3xl bg-white p-4 border border-amber-100 shadow-sm space-y-3">
            <div>
              <h2 className="text-lg font-bold">被リンク</h2>
              <p className="text-xs text-stone-500">
                このページへリンクしている記事。周辺分野の発見に強い。
              </p>
            </div>

            {yokaiLikeBacklinks.length === 0 ? (
              <p className="text-sm text-stone-400">まだ候補がありません。</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {yokaiLikeBacklinks.map((item) => (
                  <button
                    key={item.title}
                    onClick={() => handleTrail(item.title)}
                    className={`rounded-full px-3 py-1 text-xs border ${
                      isYokaiLike(item.title)
                        ? "bg-sky-100 text-sky-800 border-sky-200"
                        : "bg-stone-100 text-stone-700 border-stone-200"
                    }`}
                  >
                    {item.title}
                  </button>
                ))}
              </div>
            )}
          </article>
        </section>

        <section className="rounded-3xl bg-white p-4 border border-amber-100 shadow-sm space-y-3">
          <div>
            <h2 className="text-lg font-bold">カテゴリ</h2>
            <p className="text-xs text-stone-500">
              記事が属している分類。妖怪・民俗・地域の手がかり。
            </p>
          </div>

          {categories.length === 0 ? (
            <p className="text-sm text-stone-400">まだカテゴリがありません。</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {categories.map((category) => (
                <span
                  key={category.title}
                  className={`rounded-full px-3 py-1 text-xs border ${
                    isYokaiLike(category.title)
                      ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                      : "bg-orange-100 text-orange-800 border-orange-200"
                  }`}
                >
                  {category.title}
                </span>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-3xl bg-white p-4 border border-amber-100 shadow-sm space-y-4">
          <div>
            <h2 className="text-lg font-bold">保存した記事</h2>
            <p className="text-xs text-stone-500">
              気になった記事を一時保存。あとでここから再探索できます。
            </p>
          </div>

          {savedItems.length === 0 ? (
            <p className="text-sm text-stone-400">まだ保存がありません。</p>
          ) : (
            <div className="space-y-3">
              {savedItems.map((item) => (
                <article
                  key={item.title}
                  className="rounded-2xl bg-amber-50 p-3 border border-amber-100 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-bold">{item.title}</h3>
                      <p className="line-clamp-2 text-sm leading-6 text-stone-600">
                        {item.extract}
                      </p>
                    </div>

                    <button
                      onClick={() => handleDeleteSaved(item.title)}
                      className="shrink-0 rounded-full bg-white text-red-600 px-3 py-1 text-xs font-semibold border border-red-200"
                    >
                      削除
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => handleTrail(item.title)}
                      className="rounded-full bg-amber-500 text-white px-3 py-1 text-xs font-bold"
                    >
                      掘る
                    </button>

                    <a
                      href={item.pageUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-full bg-white text-stone-700 px-3 py-1 text-xs font-bold border border-amber-200"
                    >
                      Wikipedia
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}