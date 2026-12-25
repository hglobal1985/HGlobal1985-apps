/** 慶祝：葉子灑出來、瓢蟲飛過去。畫的程式第一次用到才下載。 */
import type { Cheer } from "../types.ts";

export const cheer: Cheer = (kind, at) => void import("./leaves").then((m) => m.play(kind, at)).catch(() => undefined);
