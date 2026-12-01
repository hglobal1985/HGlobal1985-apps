import { Platform, Share } from "react-native";

/** 把文字資料存成 CSV：網頁直接下載（加 BOM 讓 Excel 開中文不亂碼），手機走系統分享選單。 */
const cell = (v: string | number | null | undefined) => {
  const t = String(v ?? "");
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
export const toCsv = (rows: (string | number | null | undefined)[][]) => rows.map((r) => r.map(cell).join(",")).join("\r\n");

export async function exportCsv(fileName: string, rows: (string | number | null | undefined)[][]): Promise<void> {
  const text = toCsv(rows);
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(new Blob(["﻿", text], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return;
  }
  await Share.share({ title: fileName, message: text });
}
