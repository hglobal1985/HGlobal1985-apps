/** 合成背景音樂：手機 App 版先不做（網頁版見 render.web.ts）。 */
import type { SongId } from "../../../shared/src/music.ts";

export const HEAD = 16;
export const renderSong = (_id: SongId, _upTo?: number): Promise<AudioBuffer> => Promise.reject(new Error("這個版本不能播背景音樂"));
