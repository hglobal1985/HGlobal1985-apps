/** 檔案頁正中間那一顆：這一種檔案按下去做什麼、不能的時候為什麼。只看資料，不碰畫面（測試看 tests/locker-facts.test.ts）。 */
import { type LockerFilePage, RESTING } from "@shared/locker.ts";
import { lookOf } from "../files/viewer/kind.ts";
import { isDoc, isMedia, tabOf } from "./core.ts";

export type Main = {
  key: "play" | "embed" | "image" | "doc" | "link";
  label: string;
  icon: "play" | "expand-outline" | "document-text-outline" | "open-outline";
  why?: string;
};
export function mainOf(d: Pick<LockerFilePage, "file" | "play" | "embed" | "url" | "nas">, canEmbed: boolean): Main {
  const { file: f } = d;
  if (d.play) return { key: "play", label: f.kind === "audio" ? "播放聲音" : "播放影片", icon: "play", ...(d.nas === "rest" ? { why: RESTING } : {}) };
  if (d.embed && canEmbed) return { key: "embed", label: "播放影片", icon: "play" };
  if (f.kind === "image" && d.url) return { key: "image", label: "放大看圖", icon: "expand-outline" };
  if (f.link !== undefined) return { key: "link", label: "打開連結", icon: "open-outline", ...(f.link ? {} : { why: tabOf(f) === "video" ? "這支影片現在打不開" : "這個連結沒有網址" }) };
  const look = lookOf({ name: f.name, type: f.kind });
  return { key: "doc", label: look.how === "text" ? "看全文" : "打開文件", icon: "document-text-outline", ...(!d.url ? { why: "這個檔案還沒存好，請過一會再試" } : look.how ? {} : { why: look.why }) };
}
/** 每一個分頁現在能不能用；不能用的灰色，按了說原因。 */
export type FileTab = "talk" | "sum" | "words" | "info";
export function tabsOf(d: Pick<LockerFilePage, "file" | "play" | "caption" | "text" | "url" | "words">): { key: FileTab; label: string; off?: string }[] {
  const { file: f } = d;
  const ganjing = f.kind === "ganjing";
  const [media, doc] = [isMedia(f), isDoc(f)];
  const sum = media || d.caption ? undefined : ganjing ? "乾淨世界的影片沒有摘要" : "只有影片、聲音檔才有摘要";
  const words = media || doc || d.text ? undefined : ganjing ? "乾淨世界的影片用它自己的字幕，沒有逐字稿" : f.kind === "image" ? "這張圖片上沒有讀到字" : "只有影片、聲音和文件才有逐字稿";
  return [
    { key: "talk", label: "留言" },
    { key: "sum", label: "摘要", ...(sum ? { off: sum } : {}) },
    ...(d.words ? [{ key: "words" as const, label: "逐字稿", ...(words ? { off: words } : {}) }] : []),
    { key: "info", label: "資訊" },
  ];
}
