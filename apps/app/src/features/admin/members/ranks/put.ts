/** 上傳獎章圖：先在手機上量好範圍再送；一次換整組時，一個復原把整組換回去。 */
import { api, errorText, upload } from "@kit/data";
import { flashText, type Picked, readPixels, undoBar } from "@kit/ui";
import type { RankView, Saved } from "@shared/id-api.ts";
import { freshId } from "../data.ts";
import { measure, rankOfFile } from "./measure.ts";

export async function putBadge(set: string, rank: string, file: Blob): Promise<Saved> {
  const img = await readPixels(file);
  const m = img && measure(img.width, img.height, img.data);
  if (img && !m) throw new Error("這張圖片整張都是透明的");
  const q = new URLSearchParams({ set, rank, ...(m ? { art: m.art.join(","), full: m.full.join(","), plate: String(m.plate) } : {}) });
  return upload<Saved>(`/id/badges/put?${q}`, file);
}
/** 每一個檔照檔名找獎銜；認不出來的列給他看。 */
export function sortFiles(files: readonly Picked[], ranks: readonly RankView[]): { ok: { rank: RankView; file: Picked }[]; unknown: string[] } {
  const ok = new Map<string, { rank: RankView; file: Picked }>();
  const unknown: string[] = [];
  for (const file of files) {
    const rank = rankOfFile(file.name, ranks);
    if (rank) ok.set(rank.code, { rank, file });
    else unknown.push(file.name);
  }
  return { ok: [...ok.values()], unknown };
}
export async function putWhole(set: string, list: readonly { rank: RankView; file: Picked }[], step: (done: number) => void): Promise<string[]> {
  const batches: string[] = [];
  const bad: string[] = [];
  for (const [i, x] of list.entries()) {
    step(i + 1);
    try {
      const r = await putBadge(set, x.rank.code, x.file.file);
      if (r.batch) batches.push(r.batch);
    } catch (e) {
      bad.push(`${x.rank.name}：${errorText(e)}`);
    }
  }
  freshId();
  const back = async () => {
    try {
      for (const batch of batches.reverse()) await api("POST", "/id/changes/undo", { batch });
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    freshId();
  };
  if (batches.length) undoBar(`換好 ${batches.length} 顆獎章`, back, 10);
  return bad;
}
