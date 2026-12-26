import { cleanFlags } from "../flags.ts";
import { setting } from "./def.ts";

/** 「admin」這一區的設定（誰負責見 docs/new/07-分工.md）。 */
export const adminSettings = {
  /** 功能開關（flags.ts）；前台一打開就要知道哪些開著。 */
  flags: setting(cleanFlags(null), cleanFlags, true),
  /** 上線後六件大事他怎麼回（鍵看 packages/shared/src/after.ts 的 BIG）；later＝「今天」那張卡片哪一天再出現。 */
  after: setting<{ big: Record<string, { state: "wait" | "want" | "no" | "done"; at: string }>; later: string }>({ big: {}, later: "" }, (v) => {
    const s = (v ?? {}) as { big?: Record<string, { state?: unknown; at?: unknown }>; later?: unknown };
    const big = Object.entries(s.big ?? {}).flatMap(([k, x]) => (/^[a-z]{2,20}$/.test(k) && (x?.state === "wait" || x?.state === "want" || x?.state === "no" || x?.state === "done") ? [[k, { state: x.state, at: String(x.at ?? "") }] as const] : []));
    return { big: Object.fromEntries(big), later: typeof s.later === "string" ? s.later.slice(0, 40) : "" };
  }),
};
