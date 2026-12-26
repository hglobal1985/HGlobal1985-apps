/** 會員挑了別套獎章樣式：把那一套的圖拿回來，之後每個人的獎章都畫那一套。沒挑、登出、換人就回到預設。 */
import { api } from "@kit/data";
import { sessionStore } from "@kit/session";
import { badgeLook, setBadgeLook } from "@kit/ui/badge-look.ts";
import type { BadgeLooks } from "@shared/walk/me.ts";

export function watchBadgeLook(): void {
  let asking = "";
  const sync = () => {
    const { state, viewer } = sessionStore.get();
    if (state !== "member" && state !== "guest") return;
    const want = viewer?.look ?? "";
    if (!want) {
      asking = "";
      if (badgeLook.get()) setBadgeLook(null);
      return;
    }
    if (asking === want) return;
    asking = want;
    // 每次打開都重拿一次：總部換了圖，網址後面的版本會變。
    void api<BadgeLooks>("GET", "/id/me/looks").then(
      ({ looks }) => {
        const look = looks.find((x) => x.id === want);
        if (sessionStore.get().viewer?.look === want) setBadgeLook(look && !look.main ? { id: look.id, badges: look.badges } : null);
      },
      () => void (asking = ""),
    );
  };
  sessionStore.subscribe(sync);
  sync();
}
