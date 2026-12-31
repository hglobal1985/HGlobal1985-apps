import { cleanFlags } from "../flags.ts";
import { setting, shape } from "./def.ts";

/** 「admin」這一區的設定（誰負責見 docs/new/07-分工.md）。 */
/** 畫面大小。desk＝電腦網頁版的字放大到幾 %（100＝和手機一樣大）；手機、平板各有自己的大小，不受影響。 */
export type ScreenRules = { desk: number };
const SCREEN: ScreenRules = { desk: 130 };
export const adminSettings = {
  /** 功能開關（flags.ts）；前台一打開就要知道哪些開著。 */
  flags: setting(cleanFlags(null), cleanFlags, true),
  screen: setting(SCREEN, shape(SCREEN, { desk: [100, 160] })),
  /** 上線後六件大事他怎麼回（鍵看 packages/shared/src/after.ts 的 BIG）；later＝「今天」那張卡片哪一天再出現。 */
  after: setting<{ big: Record<string, { state: "wait" | "want" | "no" | "done"; at: string }>; later: string }>({ big: {}, later: "" }, (v) => {
    const s = (v ?? {}) as { big?: Record<string, { state?: unknown; at?: unknown }>; later?: unknown };
    const big = Object.entries(s.big ?? {}).flatMap(([k, x]) => (/^[a-z]{2,20}$/.test(k) && (x?.state === "wait" || x?.state === "want" || x?.state === "no" || x?.state === "done") ? [[k, { state: x.state, at: String(x.at ?? "") }] as const] : []));
    return { big: Object.fromEntries(big), later: typeof s.later === "string" ? s.later.slice(0, 40) : "" };
  }),
};
