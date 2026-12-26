/** 背景音樂：後台「背景音樂」排的那幾首，前台輪流播（播影片時自動停）。 */

/** 網站自己合成的三首：代號 → 名字。譜在 packages/kit/src/feel/songs.ts。 */
export const SONGS = { corridor: "晨光走廊", breeze: "操場微風", bell: "放學鐘聲" } as const;
export type SongId = keyof typeof SONGS;
export type MusicItem = {
  id: string;
  title: string;
  on: boolean;
  /** 網站自己合成的那幾首；自己上傳的沒有這個。 */
  song?: SongId;
  /** 自己上傳的：檔案的鑰匙（clip/music/…）。 */
  key?: string;
};
/** volume：0～100。 */
export type MusicSettings = { on: boolean; volume: number; list: MusicItem[] };

export const MUSIC_MAX = 20;
export const MUSIC_MB = 10;
export const MUSIC_TITLE = 30;
/** 自己上傳的檔案一定放在這裡。 */
export const MUSIC_KEY = /^clip\/music\/[\w-]+\.(mp3|m4a|aac|ogg|wav)$/;
export const musicUrl = (key: string): string => `/api/v3/media/clip?k=${encodeURIComponent(key)}`;

const own = (Object.keys(SONGS) as SongId[]).map((song): MusicItem => ({ id: song, title: SONGS[song], on: true, song }));
export const DEFAULT_MUSIC: MusicSettings = { on: true, volume: 30, list: own };

export function cleanMusic(v: unknown): MusicSettings {
  const s = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof MusicSettings, unknown>>;
  if (!Array.isArray(s.list)) return DEFAULT_MUSIC;
  const seen = new Set<string>();
  const list: MusicItem[] = [];
  for (const x of s.list as Partial<MusicItem>[]) {
    const song = typeof x?.song === "string" && Object.hasOwn(SONGS, x.song) ? (x.song as SongId) : undefined;
    const key = !song && typeof x?.key === "string" && MUSIC_KEY.test(x.key) ? x.key : undefined;
    const id = song ?? key;
    if (!id || seen.has(id) || list.length >= MUSIC_MAX) continue;
    seen.add(id);
    const title = typeof x.title === "string" ? [...x.title.trim()].slice(0, MUSIC_TITLE).join("") : "";
    list.push({ id, title: title || (song ? SONGS[song] : "沒有名字的音樂"), on: x.on !== false, ...(song ? { song } : { key: key! }) });
  }
  // 三首合成的永遠都在（可以關掉，不會不見）。
  for (const x of own) if (!seen.has(x.id) && list.length < MUSIC_MAX) list.push({ ...x, on: false });
  const n = Number(s.volume);
  return { on: s.on !== false, volume: Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : DEFAULT_MUSIC.volume, list };
}
