/** 鋪滿整個畫面（手機 App 版：先鋪滿視窗）。說明看 wide.web.ts。 */
import { wide } from "./look.ts";

export const goWide = (how: "turn" | "mine"): void => wide.set(how);
export const leaveWide = (): void => wide.set("no");
