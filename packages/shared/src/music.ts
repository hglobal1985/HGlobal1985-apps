/** 背景音樂：後台「背景音樂」排的那幾首，前台隨機播，每一首都放過才重複（播影片時自動停）。 */
import { CARDS, type SkinCard } from "../../skins/cards.ts";

type All = (typeof CARDS)[number]["songs"];
type KeyOf<T> = T extends unknown ? keyof T : never;
export type SongId = KeyOf<All>;
/** 網站自己合成的：代號 → 名字，寫在每一款佈景的名片。譜在 packages/kit/src/feel/songs.ts、packages/skins/<哪一款>/songs.ts。 */
export const SONGS = Object.assign({}, ...CARDS.map((x) => x.songs)) as Record<SongId, string>;
export type MusicItem = {
  id: string;
  title: string;
  on: boolean;
  /** 網站自己合成的那幾首；自己上傳的沒有這個。 */
  song?: SongId;
  /** 自己上傳的：檔案的鑰匙（clip/music/…）。 */
  key?: string;
};
/** volume：0～100。list＝平常（經典校園）放的；more＝換上別款佈景時放的，每一款自己一份。gone＝佈景原本帶的歌裡，杜杜龍刪掉的（只從歌單拿掉，檔案都留著，可以加回來）。 */
export type MusicSettings = { on: boolean; volume: number; list: MusicItem[]; more: Record<string, MusicItem[]>; gone: string[] };

export const MUSIC_MAX = 20;
export const MUSIC_MB = 10;
export const MUSIC_TITLE = 30;
/** 自己上傳的檔案一定放在這裡。 */
export const MUSIC_KEY = /^clip\/music\/[\w-]+\.(mp3|m4a|aac|ogg|wav)$/;
export const musicUrl = (key: string): string => `/api/v3/media/clip?k=${encodeURIComponent(key)}`;

/** 每一款佈景自己的歌，全部開著：網站自己合成的（songs），或放在檔案桶的錄音（tracks）。沒有歌的佈景就放經典校園的。 */
const OWN: Record<string, readonly MusicItem[]> = Object.fromEntries(
  (CARDS as readonly SkinCard[])
    .map((x): [string, MusicItem[]] => [x.id, [...Object.entries(x.songs).map(([song, title]): MusicItem => ({ id: song, title, on: true, song: song as SongId })), ...(x.tracks ?? []).map(({ title, key }): MusicItem => ({ id: key, title, on: true, key }))]])
    .filter(([, list]) => list.length),
);
export const ownMusic = (skin: string): MusicItem[] => (OWN[skin] ?? OWN.classic!).map((x) => ({ ...x }));
/** 這一款原本帶的歌裡，現在不在歌單上的（刪掉的）：後台「加回原本的歌」用。 */
export const lostMusic = (skin: string, list: readonly MusicItem[]): MusicItem[] => ownMusic(skin).filter((x) => !list.some((y) => y.id === x.id));
/** 有自己的歌單的佈景（經典校園以外）。 */
export const MUSIC_SKINS = Object.keys(OWN).filter((x) => x !== "classic");
export const DEFAULT_MUSIC: MusicSettings = { on: true, volume: 30, list: ownMusic("classic"), more: Object.fromEntries(MUSIC_SKINS.map((x) => [x, ownMusic(x)])), gone: [] };
/** 現在這一款佈景放哪幾首（關掉的不算）。 */
export const musicFor = (s: MusicSettings, skin: string): MusicItem[] => (s.more?.[skin] ?? s.list).filter((x) => x.on);

function cleanList(v: unknown, skin: string, gone: readonly unknown[]): MusicItem[] {
  if (!Array.isArray(v)) return ownMusic(skin);
  const seen = new Set<string>();
  const list: MusicItem[] = [];
  for (const x of v as Partial<MusicItem>[]) {
    const own = OWN[skin]!.find((o) => (o.song ? o.song === x?.song : o.key === x?.key));
    const song = own?.song;
    const key = !song && typeof x?.key === "string" && MUSIC_KEY.test(x.key) ? x.key : undefined;
    const id = song ?? key;
    if (!id || seen.has(id) || list.length >= MUSIC_MAX) continue;
    seen.add(id);
    const title = typeof x.title === "string" ? [...x.title.trim()].slice(0, MUSIC_TITLE).join("") : "";
    list.push({ id, title: title || (own?.title ?? "沒有名字的音樂"), on: x.on !== false, ...(song ? { song } : { key: key! }) });
  }
  // 佈景自己帶的，除非是他自己刪掉的，不然都會在（新加的歌也會自己出現，先關著）。
  for (const x of ownMusic(skin)) if (!seen.has(x.id) && !gone.includes(x.id) && list.length < MUSIC_MAX) list.push({ ...x, on: false });
  return list;
}
export function cleanMusic(v: unknown): MusicSettings {
  const s = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof MusicSettings, unknown>>;
  if (!Array.isArray(s.list)) return DEFAULT_MUSIC;
  const more = (s.more && typeof s.more === "object" ? s.more : {}) as Record<string, unknown>;
  const n = Number(s.volume);
  const out = Array.isArray(s.gone) ? s.gone : [];
  const list = cleanList(s.list, "classic", out);
  const rest = Object.fromEntries(MUSIC_SKINS.map((x) => [x, cleanList(more[x], x, out)]));
  // 只記真的刪掉的：加回來的、不認識的都不留。
  const gone = ["classic", ...MUSIC_SKINS].flatMap((x) => lostMusic(x, x === "classic" ? list : rest[x]!)).map((x) => x.id).filter((id) => out.includes(id));
  return { on: s.on !== false, volume: Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : DEFAULT_MUSIC.volume, list, more: rest, gone };
}
