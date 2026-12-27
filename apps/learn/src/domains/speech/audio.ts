/**
 * 轉文字以前，先拿到「只有聲音」的檔案。
 * 聲音檔、MP4／MOV：直接從原本的檔案一分鐘一分鐘取，不另外存一份；讀不懂的格式才請轉檔服務抽出來，用完就刪。
 * Mux 的影片：請 Mux 準備聲音檔、下載、再請它刪掉（不佔它的儲存費）。YouTube 只用已經存好的，不在這裡去拿（pulls.ts 那一條線在拿）。
 */
import { type Audio, AudioExtractError, openAudio } from "../../../../../packages/shared/src/audio-parts.ts";
import { MUX_KEY_NOTE, extOfName } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { parse, run } from "../../kernel/db.ts";
import { HttpError, randomText } from "../../kernel/http.ts";
import { net } from "../../kernel/net.ts";
import { spendStop } from "../../kernel/spend.ts";
import { pour } from "../files/blobs.ts";
import { muxApi, muxFile } from "../media/mux.ts";
import { wakeSound } from "./pull-list.ts";
import { PART } from "./src.ts";
import type { Row } from "./store.ts";
import { forgetAudio, keptAudio } from "./youtube.ts";

/** 再試也一樣（沒有聲音、檔案不見了）：直接算沒做成，不要一直試。 */
export class NoSound extends Error {}
/** 還沒準備好：幾秒後再來，不算失敗。 */
export class Later extends Error {
  readonly sec: number;
  constructor(sec: number, note: string) {
    super(note);
    this.sec = sec;
  }
}
export type Say = (stage: string) => Promise<void>;
const MAX = 600 * 1024 * 1024;
const tempKey = (ext: string): string => `tr-audio/${Date.now().toString(36)}${randomText(12)}.${ext}`;
export const isTemp = (key: string | null): key is string => !!key?.startsWith("tr-audio/");

/** 打開檔案桶裡的聲音，要哪一分鐘就只讀那一段。 */
export async function openKey(b: Base, key: string): Promise<Audio> {
  const head = await b.env.MEDIA.head(key);
  if (!head) throw new NoSound("找不到這個檔案，可能已經刪掉了");
  const read = async (offset: number, length: number): Promise<Uint8Array> => {
    const o = await b.env.MEDIA.get(key, { range: { offset, length } });
    return o ? new Uint8Array(await new Response(o.body as ReadableStream).arrayBuffer()) : new Uint8Array();
  };
  return openAudio(read, head.size, PART);
}
/** 讀不懂的格式（WebM、AVI、WAV…）：請轉檔服務抽出聲音，先放暫存的位置。 */
async function convert(b: Base, from: string): Promise<string> {
  if (await spendStop(b, "box")) throw new NoSound("這種格式現在不能轉文字，換成 MP4 或 MP3 再放一次就可以");
  const o = b.env.CONVERT ? await b.env.MEDIA.get(from) : null;
  if (!o) throw new NoSound(b.env.CONVERT ? "找不到這個檔案，可能已經刪掉了" : "這種格式暫時不能轉逐字稿");
  const res = await b.env.CONVERT!.fetch(`https://convert/audio?ext=${encodeURIComponent(extOfName(from) || "bin")}&lane=0`, { method: "POST", body: o.body as ReadableStream, headers: { "content-length": String(o.size) } });
  if (res.status === 422) throw new NoSound("這個檔案讀不出聲音（可能沒有聲音，或格式太特別）");
  if (res.status === 413) throw new NoSound("這個檔案超過 2 GB，暫時不能轉逐字稿");
  if (res.status === 400) throw new NoSound("這種檔案格式不能轉逐字稿");
  if (!res.ok || !res.body) throw new Error(`轉檔服務沒有回應（${res.status}）`);
  const key = tempKey("mp3");
  await pour(b, key, res.body as ReadableStream<Uint8Array>, "audio/mpeg", MAX);
  return key;
}

type MuxNote = { asset?: string; made?: string };
type MuxFile = { id: string; name?: string; status?: string };
/** Mux：第一次來請它準備，之後每 20 秒看一次，好了就下載。 */
async function fromMux(b: Base, r: Row, ref: string, say: Say): Promise<string> {
  const note = parse<MuxNote>(r.mux_json, {});
  const keep = (n: MuxNote): Promise<number> => run(b.db, "UPDATE transcripts SET mux_json = ? WHERE src = ?", JSON.stringify(n), r.src);
  if (!note.asset) {
    const p = await muxApi(b.env, "GET", `/video/v1/playback-ids/${encodeURIComponent(ref)}`);
    const id = (p.json as { data?: { object?: { id?: string } } } | null)?.data?.object?.id;
    if (p.status === 404) throw new NoSound("Mux 找不到這支影片");
    if (!id) throw new Error(p.status ? `Mux 找不到這支影片（${p.status}）` : "連不到 Mux，或 Mux 的金鑰還沒設定");
    note.asset = id;
    await keep(note);
  }
  const path = `/video/v1/assets/${note.asset}`;
  const a = await muxApi(b.env, "GET", path);
  const data = (a.json as { data?: { static_renditions?: { files?: MuxFile[] } } } | null)?.data;
  if (!data) throw new Error(`Mux 讀不到影片資料（${a.status}）`);
  const file = (data.static_renditions?.files ?? []).find((f) => f.name === "audio.m4a");
  if (!file) {
    const made = await muxApi(b.env, "POST", `${path}/static-renditions`, { resolution: "audio-only" });
    if (made.status === 401 || made.status === 403) throw new NoSound(MUX_KEY_NOTE);
    if (!made.status || made.status >= 300) throw new Error(`Mux 沒有接受產生聲音檔（${made.status}）`);
    await keep({ ...note, made: (made.json as { data?: { id?: string } } | null)?.data?.id || "?" });
    throw new Later(20, "Mux 正在準備聲音檔");
  }
  if (file.status === "errored" || file.status === "skipped") throw new NoSound("Mux 沒辦法產生這支影片的聲音檔（影片可能沒有聲音）");
  if (file.status !== "ready") throw new Later(20, "Mux 正在準備聲音檔");
  await say("下載 Mux 的聲音檔");
  const res = await net.fetch(await muxFile(b.env, ref, "audio.m4a"), { signal: AbortSignal.timeout(600_000) });
  if (!res.ok || !res.body) throw new Error(`Mux 的聲音檔下載失敗（${res.status}）`);
  const key = tempKey("m4a");
  await pour(b, key, res.body as ReadableStream<Uint8Array>, "audio/mp4", MAX);
  if (note.made) await muxApi(b.env, "DELETE", `${path}/static-renditions/${note.made === "?" ? file.id : note.made}`).catch(() => undefined);
  return key;
}

/**
 * 準備好可以一分鐘一分鐘讀的聲音。key＝另外存了一份（下一輪直接用）；空白＝用原本的檔案。
 * 還要等的丟 Later、再試也沒用的丟 NoSound、其他錯誤可以再試。
 */
export async function soundOf(b: Base, r: Row, say: Say): Promise<{ audio: Audio; key: string }> {
  const ref = r.src.slice(r.src.indexOf(":") + 1);
  if (r.audio_key) return { audio: await openKey(b, r.audio_key), key: r.audio_key };
  if (r.src.startsWith("yt:")) {
    const key = await keptAudio(b, ref);
    if (key) return { audio: await openKey(b, key), key: "" };
    // 記著有、檔案卻不見了：放回去等，那一條線會重新拿一次。
    await forgetAudio(b, ref);
    await wakeSound(b);
    throw new Later(0, "");
  }
  if (r.src.startsWith("mux:")) {
    const key = await fromMux(b, r, ref, say);
    return { audio: await openKey(b, key), key };
  }
  await say("讀取聲音");
  try {
    return { audio: await openKey(b, ref), key: "" };
  } catch (e) {
    if (!(e instanceof AudioExtractError)) throw e;
    await say("把聲音抽出來");
    const key = await convert(b, ref);
    return { audio: await openKey(b, key), key };
  }
}
/** 說得出來的原因：HttpError 是 pour 丟的（太大、空的）。 */
export const whyOf = (e: unknown): string => (e instanceof HttpError ? e.message : e instanceof Error ? e.message : String(e)).slice(0, 200);
