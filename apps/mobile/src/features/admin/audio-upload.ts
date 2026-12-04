import * as DocumentPicker from "expo-document-picker";
import { createVideoPlayer } from "expo-video";
import { Platform } from "react-native";
import { api } from "@/api/client";

const CHUNK = 8 * 1024 * 1024; // R2 分段上傳：除最後一段外每段至少 5MB。

/** 讀取音檔長度（秒）。網頁用 Audio；App 用 expo-video 載入本機檔案讀長度（讀不到回傳 null，教材就不顯示分鐘數）。 */
export function audioDuration(file: Blob, uri?: string): Promise<number | null> {
  if (Platform.OS !== "web") return nativeDuration(uri);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    a.preload = "metadata";
    a.onloadedmetadata = () => (URL.revokeObjectURL(url), resolve(Number.isFinite(a.duration) ? a.duration : null));
    a.onerror = () => (URL.revokeObjectURL(url), resolve(null));
    a.src = url;
  });
}

function nativeDuration(uri?: string): Promise<number | null> {
  if (!uri) return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    const player = createVideoPlayer(uri);
    const finish = (v: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sub.remove();
      try {
        player.release();
      } catch {
        /* 忽略 */
      }
      resolve(v);
    };
    const check = () => (player.duration > 0 ? finish(player.duration) : undefined);
    const sub = player.addListener("statusChange", ({ status }) => (status === "readyToPlay" ? check() : status === "error" ? finish(null) : undefined));
    const timer = setTimeout(() => finish(player.duration > 0 ? player.duration : null), 8000);
    check();
  });
}

export type PickedAudio = { file: Blob; name: string; contentType: string; /** App 本機檔案位置（讀長度用）。 */ uri?: string };

/** 只選檔（還沒上傳）：新增教材時先暫存，按「新增」後才上傳。取消回傳 null。 */
export async function pickAudio(): Promise<PickedAudio | null> {
  const picked = await DocumentPicker.getDocumentAsync({ type: "audio/*", copyToCacheDirectory: true, multiple: false });
  if (picked.canceled || !picked.assets?.length) return null;
  const asset = picked.assets[0];
  const file: Blob = asset.file ?? (await (await fetch(asset.uri)).blob());
  const contentType = asset.mimeType || file.type || "audio/mpeg";
  if (!contentType.startsWith("audio/")) throw Error("請選擇音訊檔（例如 MP3、M4A）");
  return { file, name: asset.name, contentType, uri: asset.uri };
}

/** 把選好的音檔分段上傳到 R2（learn bucket），完成後該堂改為音檔。onProgress 回報 0～1。 */
export async function uploadPickedAudio(lessonId: string, audio: PickedAudio, onProgress: (p: number) => void): Promise<void> {
  const { file, name, contentType } = audio;
  const size = file.size;
  const { key, uploadId } = await api<{ key: string; uploadId: string }>("POST", `/admin/lessons/${lessonId}/audio/start`, { fileName: name, contentType, size });
  const parts: { partNumber: number; etag: string }[] = [];
  const total = Math.max(1, Math.ceil(size / CHUNK));
  for (let i = 0; i < total; i++) {
    const chunk = file.slice(i * CHUNK, Math.min(size, (i + 1) * CHUNK));
    const q = `key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}&part=${i + 1}`;
    parts.push(await api<{ partNumber: number; etag: string }>("PUT", `/admin/lessons/${lessonId}/audio/part?${q}`, chunk));
    onProgress((i + 1) / total);
  }
  await api("POST", `/admin/lessons/${lessonId}/audio/complete`, { key, uploadId, parts, durationSeconds: await audioDuration(file, audio.uri) });
}

