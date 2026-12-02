import { useMemo } from "react";
import { SvgXml } from "react-native-svg";

/**
 * 每一份 SVG 的 id 要獨一無二（杜杜龍 2026-12-02 回報：交誼廳點來點去地板突然變淺色，重新整理又好）。
 * 原因：網頁上所有內嵌 SVG 共用同一個 id 空間；換頁時舊頁面（display:none）的 SVG 還留在網頁裡，
 * 新頁面同名的漸層（例如 floor）會去引用舊頁面那份——被隱藏的漸層瀏覽器讀不到，地板就沒有上色。
 * 做法：每次載入給每份 SVG 一個流水號，把 id 與 url(#…)／href="#…" 全部加上這個流水號。
 */
let seq = 0;
export const nextScope = (): string => `s${(seq += 1)}`;
export function scopeIds(xml: string, scope: string): string {
  return xml
    .replace(/\bid="([^"]+)"/g, (_m, id: string) => `id="${id}-${scope}"`)
    .replace(/url\(#([^)]+)\)/g, (_m, id: string) => `url(#${id}-${scope})`)
    .replace(/href="#([^"]+)"/g, (_m, id: string) => `href="#${id}-${scope}"`);
}
/** 取代 SvgXml：自動把 id 加上獨一無二的流水號。 */
export function ScopedSvgXml({ xml, ...rest }: { xml: string; width?: number | string; height?: number | string; preserveAspectRatio?: string }) {
  const scope = useMemo(nextScope, []);
  const out = useMemo(() => scopeIds(xml, scope), [xml, scope]);
  return <SvgXml xml={out} {...rest} />;
}
