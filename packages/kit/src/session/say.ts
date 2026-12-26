/** 「登入後…」這種字。還不知道是誰（舊版網站的登入正在換新的、會員中心忙）的時候不可以叫他登入，先說正在認他是誰。 */
import { sessionStore } from "./session.ts";

export const loginSay = (text: string): string => (sessionStore.get().state === "unknown" ? "正在認你是誰" : text);
/** 鎖住的原因（伺服器算的，它把還沒認出來的人當訪客）：只有「要登入」的才換字。 */
export const whyShut = (g: { why: string | null; text: string }): string => (g.why === "login" ? loginSay(g.text) : g.text);
