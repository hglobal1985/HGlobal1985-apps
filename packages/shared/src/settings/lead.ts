import { DEFAULT_AUDIENCE, cleanAudience } from "../gate.ts";
import { setting } from "./def.ts";

/** 帶頭的人負責的設定。 */
export const leadSettings = {
  /** 三種身分看得到什麼。 */
  audience: setting(DEFAULT_AUDIENCE, cleanAudience),
};
