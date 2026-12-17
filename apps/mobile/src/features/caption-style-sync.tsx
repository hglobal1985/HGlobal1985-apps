import { useEffect } from "react";
import { Platform } from "react-native";
import { api } from "@/api/client";
import { CAPTION_DEFAULT, getCaptionStyle, onCaptionStyleChange, sameCaptionStyle, setCaptionStyle, type CaptionStyle } from "@/features/player/caption-style";
import { useSession } from "@/state/session";

/**
 * 字幕設定跟著帳號走（杜杜龍 2026-12-17「同帳號不同裝置登入也都統一」）。只放在根版面一處。
 * 登入、換帳號、回到這個分頁時：伺服器有存過＝這台裝置照伺服器的；伺服器沒存過、這台裝置調過＝把這台的傳上去。
 * 之後在任何地方改字幕樣式（setCaptionStyle），稍等一下就自動存到伺服器。訪客只記在這台裝置。
 */
export function CaptionStyleSync() {
  const { member } = useSession();
  const sub = member && !member.demo ? member.sub : null;
  useEffect(() => {
    if (!sub) return;
    let alive = true;
    let synced = ""; // 伺服器上現在那一份（避免把剛拿到的又傳回去）
    let timer: ReturnType<typeof setTimeout> | null = null;
    const push = () => {
      const st = getCaptionStyle();
      const json = JSON.stringify(st);
      if (json === synced) return;
      synced = json;
      void api("PUT", "/me/cc-style", { style: st }).catch(() => (synced = "")); // 失敗：下次改動或回到分頁時再傳
    };
    const pull = () =>
      api<{ style: CaptionStyle | null }>("GET", "/me/cc-style").then(
        (r) => {
          if (!alive) return;
          if (r.style) {
            setCaptionStyle(r.style); // 內部會檢查格式
            synced = JSON.stringify(getCaptionStyle());
          } else if (!sameCaptionStyle(getCaptionStyle(), CAPTION_DEFAULT)) push();
        },
        () => undefined,
      );
    void pull();
    const off = onCaptionStyleChange(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => ((timer = null), push()), 800);
    });
    const onShow = () => document.visibilityState === "visible" && !timer && void pull();
    if (Platform.OS === "web") document.addEventListener("visibilitychange", onShow);
    return () => {
      alive = false;
      off();
      if (timer) (clearTimeout(timer), push());
      if (Platform.OS === "web") document.removeEventListener("visibilitychange", onShow);
    };
  }, [sub]);
  return null;
}
