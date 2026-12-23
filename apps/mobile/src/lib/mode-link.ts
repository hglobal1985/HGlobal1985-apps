import { Platform } from "react-native";
import { restoreSavedElder, setElder } from "@/lib/elder-mode";
import { guideOn } from "@/lib/open-guide";

let pending = false; // 這次開啟的至尊模式是網址帶的（尚未被使用者自己改過）
/** 登入的人：網址帶的模式作廢，回到他自己習慣的模式（杜杜龍 2026-12-07）。 */
export function endModeLinkForMember() {
  if (!pending) return;
  pending = false;
  restoreSavedElder();
}

/**
 * 分享網址帶使用模式（杜杜龍 2026-12-07）：網址有 `?m=XL`（分享者當時是至尊模式）→ 這次開啟自動進至尊模式（不存到本機，下次回到自己習慣的模式）；
 * 沒登入的人以網址為準；已登入的人在登入狀態確認後（`endModeLinkForMember`）改回自己習慣的模式。讀完就把 `m=XL` 從網址列拿掉（避免重新整理或之後切回超派又被拉回至尊）。
 * 本檔要在 app/_layout.tsx 最早載入（早於短網址處理與導覽套件讀網址）。
 */
if (Platform.OS === "web" && typeof window !== "undefined" && !guideOn()) {
  try {
    const u = new URL(window.location.href);
    if (u.searchParams.get("m") === "XL") {
      pending = true;
      setElder({ on: true }, { temp: true });
      // 導覽套件啟動後會把網址寫回去，所以啟動前與啟動後各拿掉一次。
      const strip = () => {
        const v = new URL(window.location.href);
        if (v.searchParams.get("m") !== "XL") return;
        v.searchParams.delete("m");
        window.history.replaceState(window.history.state, "", v.pathname + v.search + v.hash);
      };
      strip();
      for (const t of [800, 2500]) setTimeout(strip, t);
    }
  } catch {
    /* 網址讀不到就當沒有 */
  }
}
