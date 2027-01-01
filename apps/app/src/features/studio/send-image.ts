/** 傳一張圖，回它的鑰匙。id＝放在誰底下（課程、系列編號）；新的還沒有編號就不給。 */
import { upload } from "@kit/data";

export type Place = "cover" | "edm" | "lesson" | "series" | "logo" | "brand" | "person";
type Saved = { key: string; url: string; width: number; height: number; bytes: number };
export const sendImage = (place: Place, id: string, file: Blob, o: { signal?: AbortSignal; onProgress?: (ratio: number) => void } = {}): Promise<Saved> => upload<Saved>(`/images/${place}${id ? `?for=${encodeURIComponent(id)}` : ""}`, file, { headers: { "content-type": file.type || "image/jpeg" }, ...o });
