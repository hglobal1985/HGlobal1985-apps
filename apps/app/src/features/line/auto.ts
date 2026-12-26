/**
 * 用 LINE 登入過的人，自動綁好官方 LINE，不用再點連結。每天最多問一次；剛連結 LINE 時（登入方式那一頁會把記號清掉）立刻問。
 * 只會「新增」，不會改掉別人的綁定；創辦人、解除過的、用別人身分看的，伺服器都會略過。
 */
import { api, refresh } from "@kit/data";
import { sessionStore } from "@kit/session";
import { kv } from "@kit/store";
import { flashText } from "@kit/ui";
import { twDay } from "@shared/time.ts";

const KEY = "hg-line-auto-bind";
/** 連結 LINE 之前叫：回來以後馬上再試一次。 */
export const askAgain = (): void => kv.del(KEY);
export async function autoBind(): Promise<void> {
  const { state, viewer, viewAs } = sessionStore.get();
  if (state !== "member" || !viewer || viewAs || viewer.founder) return;
  const mark = `${viewer.id}:${twDay(Date.now())}`;
  if (kv.get(KEY) === mark) return;
  kv.set(KEY, mark);
  const done = await api<{ bound: boolean }>("POST", "/line/auto").catch(() => null);
  if (!done?.bound) return;
  void refresh("/locker/me", "/line/", "/chat/line");
  flashText("官方 LINE 也幫你綁好了，傳過去的東西會自動存進雲端檔案", "good");
}
