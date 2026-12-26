/** 這個檔案在 App 裡面怎麼看。 */
import type { ViewFile } from "../view.ts";

export type Look = { how: "pdf" | "docx" | "pptx" | "xlsx" | "image" | "text" } | { how: null; why: string };
export function lookOf({ name, type }: Pick<ViewFile, "name" | "type">): Look {
  const ext = /\.([a-z0-9]{1,5})$/i.exec(name.trim())?.[1]?.toLowerCase() ?? "";
  if (ext === "pdf" || ext === "ai" || (!ext && type === "pdf")) return { how: "pdf" };
  if (ext === "docx" || ext === "pptx" || ext === "xlsx") return { how: ext };
  if (/^(doc|ppt|pps|xls)$/.test(ext)) return { how: null, why: `這是舊版格式（.${ext}），這裡看不了，請按「下載」` };
  if (type === "image" || /^(jpe?g|png|gif|webp|svg|avif|heic)$/.test(ext)) return { how: "image" };
  if (type === "text" || /^(txt|md|csv|srt|vtt)$/.test(ext)) return { how: "text" };
  // 沒有副檔名的簡報、文件：先當成新版格式打開，打不開會說。
  if (!ext && type === "ppt") return { how: "pptx" };
  if (!ext && type === "word") return { how: "docx" };
  if (!ext && type === "excel") return { how: "xlsx" };
  return { how: null, why: "這種檔案要下載到手機或電腦才能打開" };
}
