import { useLayoutEffect } from "react";
import { lazyPart } from "@/lib/lazy-part";
import { useSession } from "@/state/session";
import { setMine, usePermState } from "./store";

// 權限面板只有超級管理員在編輯模式才會用到：用到才下載，一般會員開網站不用多載這一包。
const PermSheets = lazyPart(() => import("./perm-sheets"), "PermSheets");

/**
 * 功能權限模組的全站掛載點（放在 app/_layout.tsx，和確認面板並排）：
 * ①把登入者自己的權限結果（member.perm）交給模組，共用元件才知道哪些元素不畫；②有權限面板要顯示時把它畫出來。
 */
export function PermHost() {
  const { member } = useSession();
  const perm = member?.perm ?? null;
  // 畫面畫出來之前就交給模組（useLayoutEffect）：被隱藏的元素不會先閃一下才消失。
  useLayoutEffect(() => setMine(perm), [perm]);
  const { sheets } = usePermState();
  return sheets.length ? <PermSheets /> : null;
}
