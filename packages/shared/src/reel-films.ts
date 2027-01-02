/** NAS 上的微信影片在短影音放哪一類（後台「微信影片分類」）。 */
import { type ReelTopicTab, REEL_TOPIC_TABS } from "./stage.ts";

/** auto＝照標籤自動分；pick＝管理員選的；off＝不放進短影音。 */
export type FilmHow = "auto" | "pick" | "off";
export type ReelFilm = { id: string; title: string; pic: string | null; seconds: number; tags: string[]; topics: ReelTopicTab[]; how: FilmHow; /** 只有管理員看得到，還沒有真的出現在短影音。 */ shut: boolean };
/** 上面那一排：每一類、還沒分到的、不放的。 */
export const FILM_SHELVES = ["all", ...REEL_TOPIC_TABS, "none", "off"] as const;
export type FilmShelf = (typeof FILM_SHELVES)[number];
/** NAS 上刪掉的：off＝已經自動下架幾支；ask＝一次不見太多，等管理員確認。POST /admin/reel-films/gone { n } 同意。 */
export type FilmsGone = { off: number; ask: { n: number; total: number } | null };
/** GET /admin/reel-films?shelf=&q=&after= */
export type ReelFilms = { items: ReelFilm[]; next: string | null; total: number; counts: Record<FilmShelf, number>; /** 已經開放、真的會出現的有幾支。 */ live: number; gone: FilmsGone };
/** POST /admin/reel-films：ids＝選好的；all＝這個篩選的每一支。to＝auto、off，或放哪幾類（空的＝只在推薦出現）。 */
export type FilmMove = { ids?: string[]; all?: { shelf: FilmShelf; q: string }; to: "auto" | "off" | ReelTopicTab[] };
