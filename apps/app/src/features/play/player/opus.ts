/** 聲音檔有兩份的時候用哪一份：播得了 Opus 的用壓小的（檔案只有四分之一），舊的手機用原本的。 */
import { playsOpus } from "@shared/opus.ts";
import type { PlayInfo } from "@shared/watch/course.ts";

export const OPUS = typeof document !== "undefined" && playsOpus((t) => document.createElement("audio").canPlayType(t));
/** spare＝壓小的萬一還是播不出來，改用的那一份；有它就代表現在用的是壓小的。 */
export const soundsOf = (i: PlayInfo | null | undefined): { sound: string | null; spare: string | null } =>
  OPUS && i?.opus ? { sound: i.opus, spare: i.sound } : { sound: i?.sound ?? null, spare: null };
