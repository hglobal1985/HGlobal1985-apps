/** 分享：一律呼叫系統分享選單（網頁 Web Share，不支援就複製連結）。 */
import { Platform, Share } from "react-native";
import { WEB_ORIGIN } from "@/central/config";
import { flash } from "@/kit";

const ymd = (d: string | null) => (d ? d.slice(0, 10).split("-").map(Number).join("/") : "");
/**
 * 分享文字裡的課程名稱（杜杜龍 2026-12-02）：「作業名稱 第2組 2027/1/1~2027/8/1 | 寰宇行動大學回家作業」（沒有小組或沒填日期就省略那一段）。
 * 加入連結、組長邀請、班主任邀請的文字都用它。
 */
export function courseLabel(a: { title: string; startsOn: string | null; endsOn: string | null }, group?: string): string {
  const range = a.startsOn || a.endsOn ? `${ymd(a.startsOn)}~${ymd(a.endsOn)}` : "";
  return `${[a.title, group ? group.replace(/\s+/g, "") : "", range].filter(Boolean).join(" ")} | 寰宇行動大學回家作業`;
}

/** 分享文字的第一句（杜杜龍 2026-12-02）：一定要講清楚是以什麼身分加入——學員、組長、班主任、助教。 */
export const joinText = (role: "學員" | "組長" | "班主任" | "助教", label: string, note = "") => `請點連結以「${role}」身分加入「${label}」${note}`;

export async function shareLink(path: string, text: string): Promise<void> {
  const url = WEB_ORIGIN + path;
  if (Platform.OS === "web") {
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ title: "寰宇行動大學回家作業", text, url });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      flash("已複製連結", "貼到 LINE 傳給學員");
    } catch {
      flash("請手動複製連結", url);
    }
    return;
  }
  await Share.share({ message: `${text}\n${url}` });
}
