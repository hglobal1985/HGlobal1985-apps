/**
 * iPhone、iPad：Safari 和主畫面的 App 各存各的登入。已登入的人先跟會員中心拿一張只能用一次的通行證，放進圖示要打開的網址，
 * 從主畫面第一次打開就是登入的（杜杜龍 2026-12-19）。蘋果只在網頁載入的當下讀設定檔，所以存在這台手機，下次載入由開頭小程式先帶上。
 * 安卓的圖示和瀏覽器共用登入，不用這個。
 */
import { useEffect } from "react";
import { api } from "@kit/data";
import { useSession } from "@kit/session";
import { PASS_KEY } from "@kit/session/core.ts";
import { fromHomeIcon } from "@kit/session/old";
import { kv } from "@kit/store";
import { isIos } from "./state";

export function useHomePass(): void {
  const { state, viewer, viewAs } = useSession();
  const id = state === "member" && !viewAs ? viewer?.id : undefined;
  useEffect(() => {
    if (state === "guest" && !viewAs) kv.del(PASS_KEY);
    if (!id || !isIos() || fromHomeIcon()) return;
    let on = true;
    void api<{ pass: string }>("POST", "/id/session/pass", { for: "install" }).then(
      ({ pass }) => {
        if (!on) return;
        kv.set(PASS_KEY, JSON.stringify({ code: pass, at: Date.now() }));
        document.querySelector('link[rel="manifest"]')?.setAttribute("href", `/manifest.webmanifest?t=${encodeURIComponent(pass)}`);
      },
      () => undefined, // 拿不到就算了：從主畫面打開時再登入一次
    );
    return () => {
      on = false;
    };
  }, [id, state, viewAs]);
}
