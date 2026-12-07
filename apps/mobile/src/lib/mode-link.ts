import { Platform } from "react-native";
import { setElder } from "@/lib/elder-mode";

/**
 * 分享網址帶使用模式（杜杜龍 2026-12-07）：網址有 `?m=XL`（分享者當時是至尊模式）→ 這次開啟自動進至尊模式（不存到本機，下次回到自己習慣的模式）；
 * 已登入與否都一樣，網址優先。讀完就把 `m=XL` 從網址列拿掉（避免重新整理或之後切回超派又被拉回至尊）。
 * 本檔要在 app/_layout.tsx 最早載入（早於短網址處理與導覽套件讀網址）。
 */
if (Platform.OS === "web" && typeof window !== "undefined") {
  try {
    const u = new URL(window.location.href);
    if (u.searchParams.get("m") === "XL") {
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
