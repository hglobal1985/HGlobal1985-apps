import { router, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { finishWebReturn, hasSavedWebLogin, OtherBrowserError, takeSignInNote, webSsoAdopt } from "@/api/central";
import { CentralError } from "@/lib/central-client";
import { flashText } from "@/ui/flash-notice";
import { useSession } from "@/state/session";
import { Button, LoadingView, NoticeBox, Screen } from "@/ui";

/** Web 登入中繼回傳頁：讀取 fragment 中的 id_token 完成登入（之後立即清掉網址中的資料）。 */
export default function AuthDone() {
  const { reloadMember } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [next, setNext] = useState<string | null>(null); // 換了瀏覽器：登入前的頁面，重新登入後接著去
  // 只執行一次：登入完成後 reloadMember 會換成新的函式，原本會讓這個 effect 再跑第二次，
  // 第二次找不到「登入進行中」的暫存（第一次已經用掉），就跳出「登入狀態已失效」（杜杜龍 2026-11-21 回報）。
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    finishWebReturn()
      .then(async (to) => {
        await reloadMember();
        const note = takeSignInNote(); // 「已連結到你原本的帳號」「已連結 LINE 登入」
        if (note) flashText(note);
        // 連結登入方式（不是登入）：直接回原頁，不必再請會員中心記住瀏覽器
        if (note?.startsWith("已連結 ")) return router.replace(to as Href);
        // 讓會員中心記住這個瀏覽器，其他網頁版 App 也能自動登入；失敗時直接回原頁。
        if (!(await webSsoAdopt(to))) router.replace(to as Href);
      })
      .catch(async (e: Error) => {
        // 其實已經登入成功（例如另一個分頁剛完成登入，或重複開啟這個回傳頁）就不要嚇人，直接回首頁。
        if (hasSavedWebLogin()) {
          await reloadMember();
          // 登入從另一個瀏覽器開始、這個瀏覽器本來就登入著：直接接著做原本的事（例如完成 LINE 綁定），不回首頁（杜杜龍 2026-12-22 綁定鬼打牆）
          if (e instanceof OtherBrowserError) return router.replace(e.next as Href);
          // 連結登入方式沒成功（例如那個帳號已經是別人的）：回設定頁並說明原因，登入狀態不受影響
          const linkFail = e instanceof CentralError && e.code.startsWith("link_");
          if (linkFail) flashText(e.message);
          router.replace((linkFail ? "/me" : "/") as Href);
          return;
        }
        if (e instanceof OtherBrowserError) setNext(e.next);
        setError(e.message);
      });
  }, [reloadMember]);
  return (
    <Screen title="登入">
      {error ? (
        <>
          <NoticeBox tone={next ? "warning" : "danger"} text={error} />
          {next ? (
            <Button label="繼續登入" icon="log-in-outline" fullWidth onPress={() => router.replace({ pathname: "/me", params: { next } })} />
          ) : (
            <Button label="回到設定頁" onPress={() => router.replace("/me")} />
          )}
        </>
      ) : (
        <LoadingView />
      )}
    </Screen>
  );
}
