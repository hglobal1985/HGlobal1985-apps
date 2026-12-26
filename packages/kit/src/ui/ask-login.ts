/** 按了才發現要登入：`if (!viewer) return askLogin("登入後就能訂閱", "有新內容會通知你。")`；還不知道是誰的時候不會叫他登入。 */
import { go } from "../layers/go.ts";
import { herePath } from "../session/old";
import { sessionStore } from "../session/session.ts";
import { confirmSheet } from "./confirm.tsx";
import { flashText } from "./flash.ts";

export async function askLogin(title = "登入後就能用", message?: string): Promise<void> {
  if (sessionStore.get().state === "unknown") return flashText("正在認你是誰，等一下再按一次");
  if (await confirmSheet({ title, message, confirmLabel: "登入", cancelLabel: "先不要" })) go(`/gate?back=${encodeURIComponent(herePath())}`);
}
