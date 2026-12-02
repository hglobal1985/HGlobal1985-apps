/**
 * 新版本自動提示（杜杜龍 2026-12-02）：網站程式有更新時，網頁版自動在畫面正中央跳出超明顯的視窗，點一下就重新載入、升級到最新版。
 * 做法：開啟時記下目前的版本編號（GET /api/version 的 sha＝部署時的 git 提交編號），之後每 60 秒與回到前景時再問一次，編號不一樣就跳出視窗。
 * 視窗用共用的繳作業提示視窗元件（lib/game-dialog.tsx），不能關掉（只有「立即更新」一顆鈕）；查詢失敗（離線、暫時連不上）就當作沒有更新，不打擾使用者。手機 App 版不用（它走商店更新）。
 */
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { GameDialog } from "@/lib/game-dialog";
import { api } from "@/api/client";

const CHECK_MS = 60_000;

async function currentSha(): Promise<string | null> {
  try {
    const v = await api<{ sha?: string | null }>("GET", "/version");
    return v.sha ?? null;
  } catch {
    return null;
  }
}

export function UpdatePrompt() {
  const [stale, setStale] = useState(false);
  const base = useRef<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    let alive = true;
    const check = async () => {
      if (document.hidden) return;
      const sha = await currentSha();
      if (!alive || !sha) return;
      if (base.current === null) base.current = sha;
      else if (sha !== base.current) setStale(true);
    };
    void check();
    const t = setInterval(() => void check(), CHECK_MS);
    const onVis = () => void check();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  return <GameDialog open={stale} emoji="🎉" title="有新版本囉！" message="新增了功能，請點一下按鈕立即更新，幾秒鐘就完成。" actions={[{ label: "立即更新", onPress: () => window.location.reload() }]} />;
}
