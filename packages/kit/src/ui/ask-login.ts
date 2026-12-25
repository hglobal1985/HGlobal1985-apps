/** 按了才發現要登入：`if (!viewer) return askLogin("登入後就能訂閱", "有新內容會通知你。")` */
import { go } from "../layers/go.ts";
import { herePath } from "../session/old";
import { confirmSheet } from "./confirm.tsx";

export async function askLogin(title = "登入後就能用", message?: string): Promise<void> {
  if (await confirmSheet({ title, message, confirmLabel: "登入", cancelLabel: "先不要" })) go(`/gate?back=${encodeURIComponent(herePath())}`);
}
