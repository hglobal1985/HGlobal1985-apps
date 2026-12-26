/**
 * 檔案的封面（blobs.thumb_key）：文件第一頁、影片的畫面、照片的小圖。同一份檔案全站只做一次。
 * 簡報、Word、PDF、文字檔用雲端瀏覽器照原本的排版畫；舊格式、試算表、太大的請轉檔服務；蘋果的文件用檔案裡附的圖。
 */
import { SITES } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Env } from "../../kernel/env.ts";
import { rawUrl } from "../locker/raw.ts";
import { reader } from "../locker/facts.ts";
import { unzipOne, zipEntries } from "../locker/headers.ts";
import { smallPic } from "../locker/press.ts";
import { frameAt } from "../media/frame.ts";
import type { Shooter } from "../media/shots.ts";
import { MAX_BYTES, readTwice, readable } from "../media/thumbs.ts";
import { Bad, Busy, Gone, convert } from "./convert.ts";
import { type Way, pageKind } from "./kinds.ts";

export type Drawn = { pic: ArrayBuffer; pages: number };
export type File = { hash: string; ext: string; key: string; bytes: number; type: string };
/** 測試換成假的。 */
export const camera = { first: (s: Shooter, url: string, wide: boolean): Promise<Drawn> => s.firstPage(url, wide) };

/** 檔案頁上封面會放得很大，清單上也用同一張：最長邊 1080 剛好清楚又不會太慢。 */
const SHAPE = { width: 1080, height: 1080, fit: "scale-down", background: "#ffffff" };
async function fit(env: Env, data: ArrayBuffer): Promise<ArrayBuffer> {
  const input = env.IMAGES ? await readable(data, SHAPE.width).catch(() => null) : null;
  if (!input) return data;
  const out = await (await env.IMAGES!.input(input.body).transform(SHAPE).output({ format: "image/jpeg", quality: 80 })).response().arrayBuffer();
  return out.byteLength ? out : data;
}
/** Keynote、Pages、Numbers：新的是資料夾裡的 preview.jpg，舊的在 QuickLook 裡面。 */
const INSIDE = /^(?:.*\/)?(?:preview\.jpg|QuickLook\/Thumbnail\.jpg|preview-web\.jpg|preview-micro\.jpg)$/i;
async function apple(b: Base, x: File): Promise<ArrayBuffer> {
  const read = reader(b.env, x.key, x.bytes);
  const list = (await zipEntries(read, x.bytes))?.filter((e) => INSIDE.test(e.name)).sort((p, q) => q.size - p.size) ?? [];
  const pic = await unzipOne(read, list[0]);
  if (!pic?.size) throw new Bad("檔案裡沒有附預覽圖");
  return pic.arrayBuffer();
}
export async function draw(b: Base, x: File, way: Way, shooter: Shooter): Promise<Drawn> {
  const got = await one(b, x, way, shooter);
  if (got.pic.byteLength < 12) throw new Bad("畫出來是空的");
  return way === "image" ? got : { ...got, pic: await fit(b.env, got.pic) };
}
async function one(b: Base, x: File, way: Way, shooter: Shooter): Promise<Drawn> {
  switch (way) {
    case "page": {
      const url = await rawUrl(b.env, x.key);
      if (!url) throw new Busy("還沒有設定檔案網址的鑰匙");
      const kind = pageKind(x.ext)!;
      return camera.first(shooter, `${SITES.learn}/office/cover?k=${kind}&u=${encodeURIComponent(url)}`, kind === "pptx");
    }
    case "office": {
      const res = await convert(b, "cover", x.ext, x.key);
      return { pic: await res.arrayBuffer(), pages: Number(res.headers.get("x-pages")) || 0 };
    }
    case "apple":
      return { pic: await apple(b, x), pages: 0 };
    case "video": {
      const pic = (await frameAt(b.env, x.key, 1).catch(() => null)) ?? (await frameAt(b.env, x.key, 0));
      if (!pic) throw new Bad("影片太大或太長，抓不到畫面");
      return { pic, pages: 0 };
    }
    case "image": {
      if (x.bytes > MAX_BYTES) throw new Bad("圖片太大");
      const o = await readTwice(b.env, x.key);
      if (!o) throw new Gone("檔案不見了");
      const pic = await smallPic(b.env, await o.arrayBuffer(), x.type);
      if (!pic) throw new Bad("這張圖打不開");
      return { pic, pages: 0 };
    }
  }
}
