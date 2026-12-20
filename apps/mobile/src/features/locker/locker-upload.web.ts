import { api, apiUpload, UPLOAD_CANCELLED } from "@/api/client";

/**
 * Line儲存櫃在網頁上直接上傳（杜杜龍 2026-12-11）：照片交給伺服器依「Line儲存櫃專屬設定」壓縮；
 * 影片先原檔上傳（和 LINE 傳來的一樣標成「待壓縮」），並擷取一格當預覽圖；其他檔案原樣存。
 * 影片壓縮：有編輯權的人在瀏覽器裡依專屬設定的影片規格重新錄製（時間約等於影片長度），壓完比原檔小才換掉。
 */
export type UploadStep = { label: string; pct: number | null };
export const lockerUploadSupported = true;
/** 超過這個大小就切成一段一段傳（Cloudflare 一次請求最多 100MB）；單檔上限＝Line儲存櫃設定的「單一檔案上限」（杜杜龍 2026-12-16 加大上限）。 */
const CHUNK_FROM_MB = 40;

export function pickLockerFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const el = document.createElement("input");
    el.type = "file";
    el.multiple = true;
    el.style.display = "none";
    let done = false;
    const finish = (fs: File[]) => {
      if (done) return;
      done = true;
      el.remove();
      resolve(fs);
    };
    el.addEventListener("change", () => finish(Array.from(el.files ?? [])));
    el.addEventListener("cancel", () => finish([]));
    document.body.appendChild(el);
    el.click();
  });
}

/** 影片的尺寸、長度與一格預覽圖（讀不到就都給空的，不擋上傳）。 */
export async function probe(file: Blob): Promise<{ w: number; h: number; dur: number; poster: Blob | null }> {
  const url = URL.createObjectURL(file);
  try {
    return await probeAt(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** 同上，但讀網址（補做封面用：雲端上的影片，瀏覽器只讀開頭一段就能擷取畫面）。 */
export async function probeAt(url: string): Promise<{ w: number; h: number; dur: number; poster: Blob | null }> {
  try {
    const v = document.createElement("video");
    v.preload = "auto";
    v.muted = true;
    v.playsInline = true;
    await new Promise<void>((ok, bad) => {
      v.onloadedmetadata = () => ok();
      v.onerror = () => bad(Error("讀不到影片"));
      v.src = url;
      setTimeout(() => bad(Error("讀取影片逾時")), 8000);
    });
    v.currentTime = Math.min(0.5, (v.duration || 1) / 2);
    await new Promise<void>((r) => {
      v.onseeked = () => r();
      setTimeout(r, 1500);
    });
    const s = Math.min(1, 640 / Math.max(1, v.videoWidth, v.videoHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(2, Math.round(v.videoWidth * s));
    c.height = Math.max(2, Math.round(v.videoHeight * s));
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    const poster = await new Promise<Blob | null>((r) => c.toBlob((b) => r(b), "image/jpeg", 0.8));
    v.removeAttribute("src");
    v.load();
    return { w: v.videoWidth, h: v.videoHeight, dur: Number.isFinite(v.duration) ? Math.round(v.duration) : 0, poster };
  } catch {
    return { w: 0, h: 0, dur: 0, poster: null };
  }
}

export async function uploadLockerFiles(owner: string, folderId: string, files: File[], maxMb: number, onStep: (s: UploadStep | null) => void, level = "team", /** 「自訂」權限的條件（杜杜龍 2026-12-17）。 */ rule?: object, /** 已經存過同一個檔案時不報錯、直接用那一個（聊天室傳檔案用）。 */ reuse = false, /** 按 ✕ 取消：正在傳的那個中斷，後面的不傳。 */ signal?: AbortSignal): Promise<{ ok: number; errors: string[]; /** 存好的檔案編號（更換檔案用）。 */ ids: string[] }> {
  let ok = 0;
  const errors: string[] = [];
  const ids: string[] = [];
  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) break;
    const f = files[i]!;
    const tag = files.length > 1 ? `（${i + 1}/${files.length}）` : "";
    try {
      if (f.size > maxMb * 1024 * 1024) throw Error(`「${f.name}」超過單檔上限 ${maxMb}MB。很大的影片可以先上傳到你自己的 YouTube，再按＋›「YouTube 影片」把連結貼進來`);
      const isVideo = f.type.startsWith("video/");
      const info = isVideo ? await probe(f) : { w: 0, h: 0, dur: 0, poster: null };
      onStep({ label: `上傳中${tag}：${f.name}`, pct: 0 });
      const q = `owner=${encodeURIComponent(owner)}&folder=${encodeURIComponent(folderId)}&name=${encodeURIComponent(f.name)}&type=${encodeURIComponent(f.type)}&w=${info.w}&h=${info.h}&dur=${info.dur}&level=${encodeURIComponent(level)}${rule && level === "custom" ? `&rule=${encodeURIComponent(JSON.stringify(rule))}` : ""}${reuse ? "&reuse=1" : ""}`;
      const step = (p: number) => onStep({ label: `上傳中${tag}：${f.name}`, pct: p });
      let up: { id: string | null };
      if (f.size <= CHUNK_FROM_MB * 1024 * 1024) up = await apiUpload<{ id: string | null }>("PUT", `/locker/upload?${q}`, f, step, signal);
      else {
        // 大檔：開始 → 一段一段傳（每段失敗自動再試 2 次）→ 完成。
        const meta = { owner, folderId, name: f.name, type: f.type };
        const st = await api<{ key: string; uploadId: string; chunkBytes: number; id?: string }>("POST", "/locker/upload/start", { ...meta, size: f.size, reuse });
        if (st.id) {
          ids.push(st.id);
          ok++;
          continue;
        }
        const total = Math.ceil(f.size / st.chunkBytes);
        const parts: { partNumber: number; etag: string }[] = [];
        for (let n = 0; n < total; n++) {
          const blob = f.slice(n * st.chunkBytes, Math.min(f.size, (n + 1) * st.chunkBytes));
          const path = `/locker/upload/part?owner=${encodeURIComponent(owner)}&key=${encodeURIComponent(st.key)}&uploadId=${encodeURIComponent(st.uploadId)}&part=${n + 1}`;
          let done: { partNumber: number; etag: string } | null = null;
          for (let tries = 0; !done; tries++) {
            try {
              done = await apiUpload<{ partNumber: number; etag: string }>("PUT", path, blob, (p) => step(Math.round(((n + p / 100) / total) * 100)), signal);
            } catch (e) {
              if (tries >= 2 || signal?.aborted) throw e;
              await new Promise((r) => setTimeout(r, 1500));
            }
          }
          parts.push(done);
        }
        up = await api<{ id: string | null }>("POST", "/locker/upload/complete", { ...meta, w: info.w, h: info.h, dur: info.dur, level, rule, key: st.key, uploadId: st.uploadId, parts });
      }
      if (up.id && info.poster) await api("PUT", `/locker/items/${up.id}/thumb`, info.poster).catch(() => undefined);
      if (up.id) ids.push(up.id);
      ok++;
    } catch (e) {
      // 按 ✕ 取消的不算錯誤，也不再傳後面的檔案。
      if (signal?.aborted || (e as Error).message === UPLOAD_CANCELLED) break;
      errors.push((e as Error).message);
    }
  }
  onStep(null);
  return { ok, errors, ids };
}
