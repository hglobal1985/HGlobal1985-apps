/** 背景音樂（手機 App 版先不播；網頁版見 music.web.ts）。 */
import type { MusicPlayer } from "./music-types.ts";

export const music: MusicPlayer = { play: () => undefined, pause: () => undefined, fresh: () => undefined, preview: (_i, _v, on) => (on.done(false), () => undefined) };
