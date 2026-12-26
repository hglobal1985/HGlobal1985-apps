/**
 * Mux 的影片：確認過權限之後，由伺服器簽一個有時效的播放網址（影片本身是鎖起來的）。
 * 機密：MUX_SIGNING_KEY_ID、MUX_SIGNING_PRIVATE_KEY（播放）；MUX_TOKEN_ID、MUX_TOKEN_SECRET（列影片、準備聲音檔）。
 */
import type { Env } from "../../kernel/env.ts";
import { net } from "../../kernel/net.ts";

const b64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const b64json = (v: unknown): string => b64url(new TextEncoder().encode(JSON.stringify(v)));
function fromB64(text: string): Uint8Array<ArrayBuffer> {
  const s = text.replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!s || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error("金鑰格式不對");
  return Uint8Array.from(atob(s + "=".repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
}
function der(tag: number, body: Uint8Array): Uint8Array<ArrayBuffer> {
  const len: number[] = [];
  for (let n = body.length; n; n = Math.floor(n / 256)) len.unshift(n & 255);
  return new Uint8Array([tag, ...(body.length < 128 ? [body.length] : [0x80 | len.length, ...len]), ...body]);
}
/** Mux 給的私鑰有好幾種包法（Base64 包著 PEM、PKCS#1、PKCS#8）：全部轉成瀏覽器標準要的 PKCS#8。 */
export function parsePrivateKey(secret: string): Uint8Array<ArrayBuffer> {
  let text = secret.trim().replace(/\\n/g, "\n");
  if (!text.includes("-----BEGIN ")) {
    const raw = fromB64(text);
    text = new TextDecoder().decode(raw);
    if (!text.includes("-----BEGIN ")) return raw;
  }
  const m = /-----BEGIN (RSA )?PRIVATE KEY-----([\s\S]*?)-----END (RSA )?PRIVATE KEY-----/.exec(text);
  if (!m || (m[1] ?? "") !== (m[3] ?? "")) throw new Error("金鑰格式不對");
  const bytes = fromB64(m[2]!);
  if (!m[1]) return bytes;
  const head = [0x02, 0x01, 0x00, 0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  return der(0x30, new Uint8Array([...head, ...der(0x04, bytes)]));
}

let kept: { id: string; key: CryptoKey } | null = null;
/** aud：v 播放、t 縮圖。沒設金鑰、金鑰壞掉都回 null（只記種類，不記內容）。 */
async function token(env: Env, ref: string, aud: "v" | "t", seconds: number, extra: Record<string, string | number> = {}): Promise<string | null> {
  const id = env.MUX_SIGNING_KEY_ID?.trim();
  if (!id || !env.MUX_SIGNING_PRIVATE_KEY) return null;
  try {
    if (kept?.id !== id) kept = { id, key: await crypto.subtle.importKey("pkcs8", parsePrivateKey(env.MUX_SIGNING_PRIVATE_KEY), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]) };
    // 到期時間對齊到十分鐘：短時間內同一支的網址一樣，手機的快取才用得到。
    const exp = Math.ceil(Date.now() / 600_000) * 600 + seconds;
    const text = `${b64json({ alg: "RS256", typ: "JWT", kid: id })}.${b64json({ sub: ref, aud, exp, ...extra })}`;
    return `${text}.${b64url(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kept.key, new TextEncoder().encode(text))))}`;
  } catch (e) {
    console.error("影片簽名失敗：", e instanceof Error ? e.name : "");
    return null;
  }
}

export type MuxPlay = {
  /** 只開放這一段（秒）；播放器的時間從 0 開始。 */
  from?: number;
  to?: number;
  /** 最高畫質：短影音 720p、挑畫面的小預覽 270p。 */
  max?: "270p" | "720p" | "1080p";
  seconds?: number;
};
/** 播放網址（HLS）。剪輯和畫質的參數一定要簽進去，只寫在網址上 Mux 不會理。 */
export async function muxPlay(env: Env, ref: string, o: MuxPlay = {}): Promise<string | null> {
  const cut = o.to === undefined && !o.from ? {} : { asset_start_time: Math.max(0, Math.floor(o.from ?? 0)), ...(o.to === undefined ? {} : { asset_end_time: Math.max(Math.floor(o.from ?? 0) + 1, Math.ceil(o.to)) }) };
  const t = await token(env, ref, "v", o.seconds ?? 6 * 3600, { ...cut, ...(o.max ? { max_resolution: o.max } : {}) });
  return t && `https://stream.mux.com/${encodeURIComponent(ref)}.m3u8?token=${t}`;
}
/** 某一秒的畫面。 */
export async function muxShotUrl(env: Env, ref: string, sec: number, width = 480): Promise<string | null> {
  const t = await token(env, ref, "t", 3600, { time: String(Math.max(0, Math.round(sec * 1000) / 1000)), width: String(Math.min(1920, Math.max(160, Math.round(width)))) });
  return t && `https://image.mux.com/${encodeURIComponent(ref)}/thumbnail.jpg?token=${t}`;
}
export async function muxShot(env: Env, ref: string, sec: number, width = 1280): Promise<Uint8Array | null> {
  const url = await muxShotUrl(env, ref, sec, width);
  const res = url ? await net.fetch(url, { signal: AbortSignal.timeout(10_000) }).catch(() => null) : null;
  return res?.ok ? new Uint8Array(await res.arrayBuffer()) : null;
}
/** 影片附帶的檔案（逐字稿用的 audio.m4a）。 */
export async function muxFile(env: Env, ref: string, name: string): Promise<string> {
  const t = await token(env, ref, "v", 3600);
  return `https://stream.mux.com/${encodeURIComponent(ref)}/${name}${t ? `?token=${t}` : ""}`;
}
/** 這支影片現在播得出來嗎；why＝給管理的人看的一句話。unknown＝這一刻問不到，不可以當成壞掉。 */
export async function muxCheck(env: Env, ref: string): Promise<{ ok: boolean; unknown?: boolean; why: string }> {
  const url = await muxPlay(env, ref);
  if (!url) return { ok: false, unknown: true, why: "Mux 的簽名金鑰還沒設定或格式不對" };
  const res = await net.fetch(url, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (res?.ok) return { ok: true, why: "" };
  if (res?.status === 404) return { ok: false, why: "Mux 找不到這支影片，請重新選一支" };
  if (res?.status === 403) return { ok: false, unknown: true, why: "Mux 不接受簽名：金鑰和這支影片要在同一個 Mux 環境" };
  return { ok: false, unknown: true, why: res ? `Mux 回應 ${res.status}` : "連不到 Mux" };
}

export type MuxAnswer = { status: number; json: unknown };
export const muxReady = (env: Env): boolean => !!env.MUX_TOKEN_ID?.trim() && !!env.MUX_TOKEN_SECRET?.trim();
/** 叫 Mux 做事（列影片、準備聲音檔、刪掉聲音檔）。連不上 status 是 0。 */
export async function muxApi(env: Env, method: string, path: string, body?: unknown): Promise<MuxAnswer> {
  if (!muxReady(env)) return { status: 0, json: null };
  const auth = `Basic ${btoa(`${env.MUX_TOKEN_ID!.trim()}:${env.MUX_TOKEN_SECRET!.trim()}`)}`;
  const res = await net.fetch(`https://api.mux.com${path}`, { method, headers: { authorization: auth, ...(body === undefined ? {} : { "content-type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15_000) }).catch(() => null);
  return { status: res?.status ?? 0, json: (await res?.json().catch(() => null)) ?? null };
}
export type MuxVideo = { asset: string; ref: string | null; title: string; seconds: number; ratio: number | null; at: string | null; ready: boolean; pic: string | null };
type RawAsset = { id: string; status?: string; duration?: number; created_at?: string; aspect_ratio?: string; passthrough?: string; meta?: { title?: string }; playback_ids?: { id: string; policy: string }[] };
/** 帳號裡的影片，一次 50 支。ref 是 null＝只有公開播放的，不能拿來放要報名的課。 */
export async function muxList(env: Env, cursor?: string | null): Promise<{ videos: MuxVideo[]; next: string | null } | null> {
  const r = await muxApi(env, "GET", `/video/v1/assets?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
  if (r.status !== 200) return null;
  const b = r.json as { data?: RawAsset[]; next_cursor?: string | null };
  const videos = await Promise.all(
    (b.data ?? []).map(async (a): Promise<MuxVideo> => {
      const ref = a.playback_ids?.find((p) => p.policy === "signed")?.id ?? null;
      const [w, h] = (a.aspect_ratio ?? "").split(":").map(Number);
      return { asset: a.id, ref, title: (a.meta?.title || a.passthrough || "").trim().slice(0, 120), seconds: Math.round(a.duration ?? 0), ratio: w && h ? w / h : null, at: a.created_at ? new Date(Number(a.created_at) * 1000).toISOString() : null, ready: a.status === "ready", pic: ref && (await muxShotUrl(env, ref, (a.duration ?? 0) / 2, 320)) };
    }),
  );
  return { videos, next: b.next_cursor ?? null };
}
