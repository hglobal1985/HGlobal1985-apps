import { api, apiUpload, FM_FILE_MAX_MB, suggestBrands, UPLOAD_CANCELLED, type FileAud, type FileUploadStart } from "@/api/client";
import type { LockerRule } from "@/api/client";
import { coverOf } from "./file-cover";
import { textOf } from "./file-text";
import { hashFile } from "./sha256";

/**
 * 檔案總管的上傳（杜杜龍 2026-12-19）：
 * 1. 先在瀏覽器算出「內容指紋」→ 問伺服器有沒有這個檔案。**已經有的不用再傳**（只把這次勾的品牌加上去）；在回收桶的直接還原。
 * 2. 沒有的才上傳：切成一段一段傳，每段失敗自動再試；**中斷了（斷線、關掉頁面）下次再選同一個檔案會從上次那一段接著傳**。
 * 3. 傳完伺服器自己再算一次指紋核對，對不上就作廢。
 * 4. 最後補上封面圖（影片擷取一格、PDF 第一頁、Keynote／簡報的預覽圖），以及文件內文（給搜尋用，見 file-text.web.ts）。
 */
export type FileUploadMeta = { brands: string[]; aud: FileAud; rule?: LockerRule; /** 換新版：要換掉的那個檔案編號。 */ replace?: string; /** 放進哪個資料夾。 */ folder?: string; /** 有給＝每個檔案照自己的檔名再加上品牌（檔名裡有品牌名稱的）；給全部品牌。 */ autoBrands?: readonly { id: string; name: string }[] };
export type FileUploadStep = { label: string; pct: number | null };
export type FileUploadResult = { added: number; dup: number; restored: number; same: number; errors: string[]; ids: string[] };

export async function uploadLibraryFiles(files: File[], meta: FileUploadMeta, onStep: (s: FileUploadStep | null) => void, signal?: AbortSignal): Promise<FileUploadResult> {
  const out: FileUploadResult = { added: 0, dup: 0, restored: 0, same: 0, errors: [], ids: [] };
  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) break;
    const f = files[i]!;
    const tag = files.length > 1 ? `（${i + 1}/${files.length}）` : "";
    try {
      if (!f.size) throw Error(`「${f.name}」是空的檔案`);
      if (f.size > FM_FILE_MAX_MB * 1024 * 1024) throw Error(`「${f.name}」超過單檔上限 ${Math.round(FM_FILE_MAX_MB / 1024)}GB`);
      onStep({ label: `比對中${tag}：${f.name}`, pct: 0 });
      const hash = await hashFile(f, (p) => onStep({ label: `比對中${tag}：${f.name}`, pct: p }), signal);
      const base = { hash, size: f.size, name: f.name, mime: f.type, brands: meta.autoBrands && !meta.replace ? [...new Set([...meta.brands, ...suggestBrands(meta.autoBrands, f.name)])] : meta.brands, aud: meta.aud, rule: meta.rule, ...(meta.replace ? { replace: meta.replace } : {}), ...(meta.folder ? { folder: meta.folder } : {}) };
      const st = await api<FileUploadStart>("POST", "/files/upload/start", base);
      if (st.state === "dup") (out.dup++, out.ids.push(st.id));
      else if (st.state === "restored") (out.restored++, out.ids.push(st.id));
      else if (st.state === "same") out.same++;
      else {
        // 要新建項目（或真的要上傳）：先把封面、尺寸、長度、頁數準備好。
        onStep({ label: `準備封面${tag}：${f.name}`, pct: null });
        const info = await coverOf(f);
        const extra = { width: info.width, height: info.height, durationSec: info.durationSec, pages: info.pages };
        let id: string;
        if (st.state === "instant") id = st.id;
        else {
          const total = Math.ceil(f.size / st.chunkBytes);
          const have = new Set(st.done);
          const step = (p: number) => onStep({ label: `${have.size ? "接著上傳" : "上傳中"}${tag}：${f.name}`, pct: p });
          step(Math.round((have.size / total) * 100));
          for (let n = 1; n <= total; n++) {
            if (have.has(n)) continue;
            const blob = f.slice((n - 1) * st.chunkBytes, Math.min(f.size, n * st.chunkBytes));
            for (let tries = 0; ; tries++) {
              try {
                await apiUpload("PUT", `/files/upload/part?u=${encodeURIComponent(st.uploadId)}&n=${n}`, blob, (p) => step(Math.round(((n - 1 + p / 100) / total) * 100)), signal);
                break;
              } catch (e) {
                if (tries >= 3 || signal?.aborted || (e as Error).message === UPLOAD_CANCELLED) throw e;
                await new Promise((r) => setTimeout(r, 1500 * (tries + 1)));
              }
            }
          }
          onStep({ label: `核對中${tag}：${f.name}`, pct: null });
          id = (await api<{ id: string }>("POST", "/files/upload/complete", { ...base, ...extra, uploadId: st.uploadId })).id;
        }
        if (st.state === "instant" && (extra.pages || extra.durationSec)) await api("PUT", `/locker/items/${id}`, extra).catch(() => undefined);
        if (info.cover) await api("PUT", `/locker/items/${id}/thumb?auto=1`, info.cover).catch(() => undefined);
        // 第七批：把文件內文（PDF、PowerPoint、Word、Excel、純文字）讀出來存給搜尋用；讀不出來或存不進去都不擋上傳。換新版時也重讀（沒有文字就清掉舊的）。
        const text = await textOf(f);
        if (text || meta.replace) await api("PUT", `/files/items/${id}/text`, { text }).catch(() => undefined);
        out.added++;
        out.ids.push(id);
      }
    } catch (e) {
      if (signal?.aborted || (e as Error).message === UPLOAD_CANCELLED) break;
      out.errors.push((e as Error).message);
    }
  }
  onStep(null);
  return out;
}
/** 上傳結果用一句話說明。 */
export function uploadSummary(r: FileUploadResult, replace = false): string {
  if (replace) return r.same ? "這個檔案和現在的內容一模一樣，沒有換" : r.added ? "已換成新版" : (r.errors[0] ?? "沒有換成功，請再試一次");
  const parts = [r.added ? `新增 ${r.added} 個` : "", r.dup ? `${r.dup} 個本來就有（沒有重複儲存）` : "", r.restored ? `${r.restored} 個從回收桶還原` : "", r.errors.length ? `${r.errors.length} 個失敗：${r.errors[0]}` : ""].filter(Boolean);
  return parts.join("、") || "沒有上傳任何檔案";
}
