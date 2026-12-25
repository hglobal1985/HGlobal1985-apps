/** 合成背景音樂：手機 App 版先不做（網頁版見 render.web.ts）。 */
import type { SongId } from "../../../shared/src/music.ts";

export const renderSong = (_id: SongId): Promise<AudioBuffer> => Promise.reject(new Error("這個版本不能播背景音樂"));
