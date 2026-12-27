/**
 * 十二支示範短影音（全部是假的：假名、自己畫的封面、Blender 開放電影和自己做的短片）。
 * 前三支是自己主機的短片（開場短影音），再來兩支串流、七支 YouTube，中間穿插一頁四格、一頁訪客邀請。
 */
import { type Reel, type ReelEntry, type ReelFeed, type ReelTab, REEL_TABS } from "../../../../packages/shared/src/stage.ts";

type Cover = { id: string; title: string; sub: string; color: [string, string]; size: [number, number]; movie?: number; hls?: boolean };
const WIDE: [number, number] = [1280, 720];
export const COVERS: Cover[] = [
  { id: "m1", title: "早晨的第一杯水", sub: "林示範", color: ["#0C603C", "#5DB383"], size: [720, 1280], movie: 24 },
  { id: "m2", title: "三分鐘學會打招呼", sub: "王範例", color: ["#D97400", "#F5C842"], size: [960, 540], movie: 20 },
  { id: "m3", title: "一起去淨灘", sub: "陳示意", color: ["#0F78B8", "#5AAEE0"], size: [720, 720], movie: 18 },
  { id: "h1", title: "如何開一場讀書會", sub: "李樣本", color: ["#7A3DB8", "#B08AE0"], size: [960, 540], movie: 30, hls: true },
  { id: "h2", title: "海邊的一天", sub: "張測試", color: ["#118A78", "#8FCB7A"], size: WIDE },
  { id: "y1", title: "大兔子的下午", sub: "林示範", color: ["#2B8347", "#C9E27A"], size: WIDE },
  { id: "y2", title: "雪地裡的尋找", sub: "王範例", color: ["#1D2A22", "#5AAEE0"], size: WIDE },
  { id: "y3", title: "未來城市的橋", sub: "陳示意", color: ["#5F6B63", "#0F78B8"], size: WIDE },
  { id: "y4", title: "春天來了", sub: "李樣本", color: ["#5DB383", "#F5C842"], size: WIDE },
  { id: "y5", title: "咖啡跑步記", sub: "張測試", color: ["#8A6A4B", "#F08A24"], size: WIDE },
  { id: "y6", title: "理髮店大行動", sub: "吳舉例", color: ["#C62828", "#F0A24A"], size: WIDE },
  { id: "y7", title: "充電一下", sub: "鄭假名", color: ["#3A2E17", "#D97400"], size: WIDE },
];
const YT = ["aqz-KE-bpKQ", "eRsGyueVLvQ", "R6MlUcmOul8", "WhWc3b3KhnY", "PVGeM40dABA", "mN0zPOpADL4", "UXqq0ZvbOnk"];
const OWNERS = [
  { kind: "series", id: "demo-1", name: "每天三分鐘", subs: 1280 },
  { kind: "series", id: "demo-2", name: "新人第一課", subs: 356 },
  { kind: "brand", id: "demo-3", name: "示範品牌", subs: 15_400 },
] as const;
const FANS = ["林示範", "王範例", "陳示意"];

export const mediaUrl = (file: string): string => `/api/v2/media/demo/${file}`;
export function demoReel(n: number, tiny: (id: string) => string | undefined = () => undefined): Reel {
  const c = COVERS[n]!;
  const o = OWNERS[n % 3]!;
  const yt = c.id.startsWith("y");
  const kind = c.movie && !c.hls ? "clip" : "lesson";
  // YouTube 不可以從 60 秒以後開始：測試用的雲端機器沒有通過 YouTube 的驗證，它只給前一分鐘（真的手機沒有這個限制）。
  const [start, end] = yt ? [n + 2, n + 42] : c.id === "h2" ? [60, 110] : [0, c.movie!];
  return {
    id: `r-${c.id}`,
    kind,
    target: kind === "clip" ? { kind: "clip", id: c.id } : { kind: "play", id: `play-${c.id}` },
    lessonId: kind === "clip" ? null : `lesson-${c.id}`,
    courseId: kind === "clip" ? null : `course-${c.id}`,
    title: c.title,
    courseTitle: kind === "clip" ? o.name : "示範課程：把好習慣帶回家",
    who: c.sub,
    desc: n % 4 === 3 ? "" : `${c.sub}分享自己的做法，三個小步驟今天就能開始。這是示範用的說明文字，用來看看兩行的時候好不好讀。`,
    date: "2026-12-01",
    owner: { ...o, image: n % 2 ? mediaUrl(`${c.id}.webp`) : null, subscribed: n === 1 },
    href: kind === "clip" ? "/series/demo-1" : `/course/course-${c.id}?lesson=lesson-${c.id}`,
    source: yt ? { type: "yt", id: YT[n - 5]! } : c.id === "h2" ? { type: "hls", url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", whole: true } : c.hls ? { type: "hls", url: mediaUrl(`hls/${c.id}.m3u8`) } : { type: "mp4", url: mediaUrl(`${c.id}.mp4`) },
    start,
    end,
    at: `${start}-demo`,
    ratio: Math.round((c.size[0] / c.size[1]) * 1e4) / 1e4,
    poster: mediaUrl(`${c.id}.webp`),
    tiny: tiny(c.id),
    captions: n === 1 || yt ? "/api/v3/demo/captions" : null,
    likes: [3, 1204, 0, 86, 15_300][n % 5]!,
    liked: n === 3,
    comments: [2, 0, 41][n % 3]!,
    views: 120 * (n + 1) * (n + 3),
    likers: n % 5 === 2 ? [] : FANS.slice(0, 1 + (n % 3)).map((name) => ({ name, avatar: null })),
  };
}
const grid: ReelEntry = {
  insert: true,
  kind: "grid",
  id: "grid-1",
  title: "為你推薦",
  cards: [
    { key: "a", title: "每天三分鐘", sub: "系列", image: mediaUrl("m1.webp"), href: "/series/demo-1" },
    { key: "b", title: "示範中心", sub: "十二月課表", image: mediaUrl("y1.webp"), image2: mediaUrl("y4.webp"), href: "/center/demo", zoom: true },
    { key: "c", title: "新人第一課", sub: "12 堂", image: mediaUrl("m2.webp"), href: "/course/demo-2" },
    { key: "d", title: "淨灘活動", sub: "1/10（六）", image: mediaUrl("m3.webp"), href: "/course/demo-3" },
  ],
};
/** 第 page 批：第一批照順序，之後每一批換編號重來一次（真的短影音也是滑不完的）。 */
export function demoFeed(tab: ReelTab, page: number, tiny?: (id: string) => string | undefined, guest = false, tabs: ReelTab[] = [...REEL_TABS]): ReelFeed {
  if (tab === "tech") return { tab, tabs, items: [], cursor: null };
  const list: ReelEntry[] = COVERS.map((_, n) => demoReel(n, page ? undefined : tiny));
  if (tab === "subs") list.reverse();
  // 其他每一類從不同的一支開始，看得出來有換。
  const from = tab === "for" || tab === "subs" ? 0 : REEL_TABS.indexOf(tab) + 1;
  if (from > 0) list.push(...list.splice(0, from));
  list.splice(4, 0, { ...grid });
  if (guest) list.splice(8, 0, { insert: true, kind: "promo", id: "promo-1" });
  return { tab, tabs, items: page ? list.map((e) => ({ ...e, id: `${e.id}-${page}` })) : list, cursor: String(page + 1) };
}
export const demoCaptions = { cues: Array.from({ length: 25 }, (_, i): [number, number, string] => [i * 2, i * 2 + 1.7, ["這是示範字幕", "把好習慣", "帶回家", "一起慢慢變好"][i % 4]!]) };
