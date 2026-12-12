/**
 * 教材檔案上傳的共用規則（杜杜龍 2026-11-18）：圖片、照片、文件可以；影片不行；單檔最大 30MB（預設，可調整）。
 * 後端（apps/launch/src/files.ts）有同一套規則，這裡是上傳前先擋，讓使用者立刻看到提示。
 */
/** 單檔上限（MB）與圖片壓縮設定預設值；實際數值在「設定 › 儲存空間管理」調整（存在 app 設定：fileMaxMb／imageMaxSide／imageQuality）。 */
export const FILE_TOO_BIG = (mb: number) => `檔案超過 ${mb}MB。請上傳到其他雲端空間後再將連結複製貼上到這裡`;
export const FILE_NO_VIDEO = "不能上傳影片檔。請先把影片上傳到 YouTube 或其他雲端空間，再將連結複製貼上到這裡";
export const FILE_BAD_TYPE = "這種檔案格式不支援。可上傳音檔（m4a、mp3…）、圖片、PDF、Word、PowerPoint、Excel、文字檔；其他格式請上傳到雲端空間後貼連結";
/** 選檔視窗接受的格式（瀏覽器 accept 屬性）。 */
export const FILE_ACCEPT = "audio/*,.m4a,.mp3,.wav,.aac,.ogg,.opus,.flac,image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.pdf,.doc,.docx,.rtf,.odt,.ppt,.pptx,.key,.odp,.xls,.xlsx,.csv,.ods,.txt,.md";

const VIDEO = /\.(mp4|mov|m4v|avi|mkv|webm|wmv|flv|mpg|mpeg|3gp|mts|m2ts|ogv|rm|rmvb)$/i;
const OK = /\.(m4a|mp3|wav|aac|ogg|oga|opus|flac|weba|amr|aif|aiff|caf|jpe?g|png|webp|gif|heic|heif|pdf|docx?|rtf|odt|pptx?|key|odp|xlsx?|csv|ods|txt|md)$/i;
/** 圖片（會自動壓縮，壓縮畫素與封面相同）。 */
/** 音檔：上傳後是「線上播放的音檔教材」（不是下載檔）；分段上傳，單檔最大 2GB，不受一般檔案 30MB 限制。 */
export const AUDIO_EXT = /\.(m4a|mp3|wav|aac|ogg|oga|opus|flac|weba|amr|aif|aiff|caf)$/i;
export const audioType = (name: string, given: string): string => {
  if (given.startsWith("audio/")) return given;
  const e = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
  return ({ m4a: "audio/mp4", mp3: "audio/mpeg", wav: "audio/wav", aac: "audio/aac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", weba: "audio/webm", amr: "audio/amr", aif: "audio/aiff", aiff: "audio/aiff", caf: "audio/x-caf" } as Record<string, string>)[e] ?? "audio/mpeg";
};
export const COMPRESSIBLE = /\.(jpe?g|png|webp)$/i;

/** 挑到的檔案有沒有問題；沒問題回 null。圖片壓縮前的大小不設限（壓縮後才算 30MB）。
 * anyType（杜杜龍 2026-12-12，「上傳檔案」新增教材）：所有檔案類型都收，包含影片（影片教材點了是下載、不在播放器播放），只檢查大小。 */
export function fileProblem(name: string, type: string, bytes: number, maxMb: number, anyType = false): string | null {
  if (!anyType && (type.startsWith("video/") || VIDEO.test(name))) return FILE_NO_VIDEO;
  if (!anyType && !OK.test(name)) return FILE_BAD_TYPE;
  if (!COMPRESSIBLE.test(name) && !AUDIO_EXT.test(name) && bytes > maxMb * 1024 * 1024) return FILE_TOO_BIG(maxMb);
  return null;
}
