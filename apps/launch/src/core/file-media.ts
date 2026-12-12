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
