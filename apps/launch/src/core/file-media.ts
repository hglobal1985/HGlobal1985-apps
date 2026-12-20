/**
 * 附件裡的影片／音檔判斷（杜杜龍 2026-12-12「附件的影片、音檔點了直接在上方封面處播放」）：
 * 上傳檔案的格式（content_type）是 video/* 或 audio/*，或副檔名是常見影音格式，就算影音；其他檔案照舊下載。
 * 要調整「什麼算影音」只改這裡（前端只看伺服器給的 fileMedia／media）。
 */
export type FileMedia = "video" | "audio";
const VIDEO_EXT = new Set(["mp4", "m4v", "mov", "webm", "ogv"]);
const AUDIO_EXT = new Set(["mp3", "m4a", "aac", "wav", "ogg", "oga", "opus", "flac"]);
export function fileMediaOf(name: string | null | undefined, contentType: string | null | undefined): FileMedia | undefined {
  const ct = (contentType ?? "").toLowerCase();
  if (ct.startsWith("video/")) return "video";
  if (ct.startsWith("audio/")) return "audio";
  const ext = /\.([a-z0-9]+)$/i.exec((name ?? "").trim())?.[1]?.toLowerCase() ?? "";
  if (VIDEO_EXT.has(ext)) return "video";
  if (AUDIO_EXT.has(ext)) return "audio";
  return undefined;
}

/**
 * 上傳的影片／音檔教材預設放「列表」（杜杜龍 2026-12-19）：沒設定過（open_new 是 NULL）就不算附件，
 * 只有在編輯面板選了「附件」（open_new = 1）才進附件分頁。SQL 版（給清單統計用），和 fileMediaOf 同一套副檔名。
 */
const extList = (s: Set<string>) => [...s].map((e) => `'%.${e}'`);
export const notMediaFileSql = (a: string): string =>
  `NOT (${a}.kind = 'file' AND (LOWER(COALESCE(${a}.content_type, '')) LIKE 'video/%' OR LOWER(COALESCE(${a}.content_type, '')) LIKE 'audio/%' OR ${[...extList(VIDEO_EXT), ...extList(AUDIO_EXT)].map((p) => `LOWER(${a}.name) LIKE ${p}`).join(" OR ")}))`;
