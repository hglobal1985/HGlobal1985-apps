/** 背景音樂：後台「背景音樂」排的那幾首，前台隨機播，每一首都放過才重複（播影片時自動停）。 */

/** 網站自己合成的：代號 → 名字。譜在 packages/kit/src/feel/songs.ts。耶誕三首是一百多年前的老歌，沒有版權。 */
export const SONGS = { corridor: "晨光走廊", breeze: "操場微風", bell: "放學鐘聲", silent: "平安夜", jingle: "耶誕鈴聲", deck: "佈置大廳" } as const;
export type SongId = keyof typeof SONGS;
/** 每一款佈景自己的歌；沒列的佈景就放經典校園的。 */
const OWN: Record<string, readonly SongId[]> = { classic: ["corridor", "breeze", "bell"], xmas: ["jingle", "deck", "silent"] };
export type MusicItem = {
  id: string;
  title: string;
  on: boolean;
  /** 網站自己合成的那幾首；自己上傳的沒有這個。 */
  song?: SongId;
  /** 自己上傳的：檔案的鑰匙（clip/music/…）。 */
  key?: string;
};
/** volume：0～100。list＝平常（經典校園）放的；more＝換上別款佈景時放的，每一款自己一份。 */
export type MusicSettings = { on: boolean; volume: number; list: MusicItem[]; more: Record<string, MusicItem[]> };

export const MUSIC_MAX = 20;
export const MUSIC_MB = 10;
export const MUSIC_TITLE = 30;
/** 自己上傳的檔案一定放在這裡。 */
export const MUSIC_KEY = /^clip\/music\/[\w-]+\.(mp3|m4a|aac|ogg|wav)$/;
export const musicUrl = (key: string): string => `/api/v3/media/clip?k=${encodeURIComponent(key)}`;

/** 某一款佈景自己合成的歌，全部開著。 */
export const ownMusic = (skin: string): MusicItem[] => (OWN[skin] ?? OWN.classic!).map((song): MusicItem => ({ id: song, title: SONGS[song], on: true, song }));
/** 有自己的歌單的佈景（經典校園以外）。 */
export const MUSIC_SKINS = Object.keys(OWN).filter((x) => x !== "classic");
export const DEFAULT_MUSIC: MusicSettings = { on: true, volume: 30, list: ownMusic("classic"), more: Object.fromEntries(MUSIC_SKINS.map((x) => [x, ownMusic(x)])) };
/** 現在這一款佈景放哪幾首（關掉的不算）。 */
export const musicFor = (s: MusicSettings, skin: string): MusicItem[] => (s.more?.[skin] ?? s.list).filter((x) => x.on);

function cleanList(v: unknown, skin: string): MusicItem[] {
  if (!Array.isArray(v)) return ownMusic(skin);
  const seen = new Set<string>();
  const list: MusicItem[] = [];
  for (const x of v as Partial<MusicItem>[]) {
    const song = OWN[skin]!.find((o) => o === x?.song);
    const key = !song && typeof x?.key === "string" && MUSIC_KEY.test(x.key) ? x.key : undefined;
    const id = song ?? key;
    if (!id || seen.has(id) || list.length >= MUSIC_MAX) continue;
    seen.add(id);
    const title = typeof x.title === "string" ? [...x.title.trim()].slice(0, MUSIC_TITLE).join("") : "";
    list.push({ id, title: title || (song ? SONGS[song] : "沒有名字的音樂"), on: x.on !== false, ...(song ? { song } : { key: key! }) });
  }
  // 自己合成的永遠都在（可以關掉，不會不見）。
  for (const x of ownMusic(skin)) if (!seen.has(x.id) && list.length < MUSIC_MAX) list.push({ ...x, on: false });
  return list;
}
export function cleanMusic(v: unknown): MusicSettings {
  const s = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof MusicSettings, unknown>>;
  if (!Array.isArray(s.list)) return DEFAULT_MUSIC;
  const more = (s.more && typeof s.more === "object" ? s.more : {}) as Record<string, unknown>;
  const n = Number(s.volume);
  return { on: s.on !== false, volume: Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : DEFAULT_MUSIC.volume, list: cleanList(s.list, "classic"), more: Object.fromEntries(MUSIC_SKINS.map((x) => [x, cleanList(more[x], x)])) };
}
