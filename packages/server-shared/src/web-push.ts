/**
 * 手機推播（Web Push）的加密與傳送（兩個伺服器共用：寰宇行動大學、寰宇繳作業系統；杜杜龍 2026-11-27 從 apps/launch/src/push.ts 抽出）。
 * - 金鑰：VAPID 私鑰（JWK 的 JSON 文字）放在各自 Worker 的 Cloudflare Secret `VAPID_PRIVATE_JWK`；公鑰由私鑰算出。
 * - 內容依 RFC 8291（aes128gcm）加密；只用 Web Crypto，不靠外部套件。
 * - 誰該收、哪些通知要推，由各 App 自己的程式決定（行動大學 push.ts、繳作業系統 api.ts）。
 */
const enc = new TextEncoder();
type B = Uint8Array<ArrayBuffer>;
const b64u = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64u = (s: string): B => {
  const t = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(t + "===".slice((t.length + 3) % 4));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
};
const concat = (...parts: Uint8Array[]): B => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

type Jwk = { kty: "EC"; crv: "P-256"; x: string; y: string; d: string };
/** VAPID 私鑰（Cloudflare Secret 的 JSON 文字）→ JWK；格式不對或沒設定回 null。 */
export function vapidJwk(secret: string | undefined): Jwk | null {
  try {
    const j = secret ? (JSON.parse(secret) as Jwk) : null;
    return j && j.kty === "EC" && j.crv === "P-256" && j.x && j.y && j.d ? j : null;
  } catch {
    return null;
  }
}

/** 給瀏覽器訂閱用的公鑰（65 bytes 未壓縮點，base64url）；沒設定金鑰回 null。 */
export function vapidPublicKey(secret: string | undefined): string | null {
  const j = vapidJwk(secret);
  return j ? b64u(concat(new Uint8Array([4]), fromB64u(j.x), fromB64u(j.y))) : null;
}

async function vapidAuth(jwk: Jwk, endpoint: string, subject: string): Promise<string> {
  const aud = new URL(endpoint).origin;
  const header = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey("jwk", { ...jwk, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${header}.${claims}`));
  const pub = b64u(concat(new Uint8Array([4]), fromB64u(jwk.x), fromB64u(jwk.y)));
  return `vapid t=${header}.${claims}.${b64u(sig)}, k=${pub}`;
}

async function hkdf(salt: B, ikm: B, info: B, len: number): Promise<B> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, len * 8));
}

/** RFC 8291 加密（aes128gcm，單一記錄）。 */
export async function encryptPayload(p256dh: string, authSecret: string, plaintext: Uint8Array): Promise<B> {
  const uaPublic = fromB64u(p256dh);
  const auth = fromB64u(authSecret);
  const local = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const asPublic = new Uint8Array((await crypto.subtle.exportKey("raw", local.publicKey)) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(auth, ecdh, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, concat(plaintext, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

export type PushSub = { endpoint: string; p256dh: string; auth: string };
export type PushMessage = {
  title: string;
  body: string;
  link: string;
  /** 要馬上響：手機關著螢幕省電時也立刻送達，不等手機醒來（杜杜龍 2026-12-22；2026-12-23 起所有會響的通知都用，普通等級在安卓省電時會拖很久才跳出來）。 */
  now?: boolean;
  /** 這則訊息的編號：同一則不會疊兩張，不同則也不會互相蓋掉。 */
  id?: string;
  /** chat＝聊天訊息、notice＝站內通知、test＝測試；手機端用來決定怎麼疊、打開哪裡。 */
  kind?: "chat" | "notice" | "test";
  /** 未讀總數：主畫面圖示上的紅點數字。 */
  unread?: number;
  /** 手機關機、沒網路時，推播服務幫忙留多久（秒）；過了就不再送。沒給＝3 天。 */
  ttl?: number;
};
/** ok＝推播服務收下了；gone＝裝置已失效（要刪除）；retry＝對方暫時忙（之後可以再送）；error＝這支裝置送不進去。 */
export type PushResult = { r: "ok" | "gone" | "retry" | "error"; status: number; ms: number };

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * 推播內容：同時放兩種寫法。
 * - title／body／link…：背景程式 sw.js 讀的（安卓、電腦、舊的 iPhone）。
 * - web_push／notification：iPhone iOS 18.4 起的新寫法（Declarative Web Push）：就算背景程式被系統清掉，手機也會自己跳出通知；
 *   也不會因為「收到推播卻沒跳出來」被系統取消通知權限（以前 iPhone 收著收著就再也收不到，就是這樣）。
 */
export function pushPayload(site: string, { now: _now, ttl: _ttl, ...m }: PushMessage): string {
  const title = clip(m.title, 100);
  const body = clip(m.body, 220); // 推播服務一則最多約 4KB（中文一個字 3 byte、而且放兩份）
  const link = m.link.startsWith("/") ? m.link : `/${m.link}`;
  const badge = typeof m.unread === "number" ? { app_badge: m.unread } : {};
  const data = { ...m, title, body, link, at: Date.now() }; // 新寫法的手機不給背景程式整包內容，只給 notification；連結、編號、未讀數另外放在 notification.data
  return JSON.stringify({ ...data, web_push: 8030, mutable: true, ...badge, notification: { title, body, navigate: `${site}${link}`, lang: "zh-Hant-TW", dir: "ltr", tag: m.id ?? link, silent: false, data: { link, kind: m.kind ?? "notice", id: m.id ?? "", at: data.at, ...(typeof m.unread === "number" ? { unread: m.unread } : {}) } } });
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 推一則給一支裝置，回傳詳細結果。最多等 10 秒；推播服務忙（429、5xx）或連線斷掉就當場再試一次。 */
export async function deliverPush(secret: string | undefined, subject: string, sub: PushSub, msg: PushMessage, fetcher: typeof fetch = fetch): Promise<PushResult> {
  const t0 = Date.now();
  const jwk = vapidJwk(secret);
  if (!jwk) return { r: "error", status: 0, ms: 0 };
  let body: B;
  let authorization: string;
  try {
    body = await encryptPayload(sub.p256dh, sub.auth, enc.encode(pushPayload(subject, msg)));
    authorization = await vapidAuth(jwk, sub.endpoint, subject);
  } catch {
    return { r: "error", status: 0, ms: Date.now() - t0 }; // 這支裝置登記的金鑰壞了
  }
  let status = 0;
  for (let i = 0; i < 2; i++) {
    if (i) await sleep(700);
    try {
      const res = await fetcher(sub.endpoint, {
        method: "POST",
        headers: { authorization, "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: String(msg.ttl ?? 3 * 86_400), urgency: msg.now ? "high" : "normal" },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      status = res.status;
      await res.body?.cancel().catch(() => undefined);
      if (status === 404 || status === 410) return { r: "gone", status, ms: Date.now() - t0 };
      if (res.ok) return { r: "ok", status, ms: Date.now() - t0 };
      if (status !== 429 && status < 500) return { r: "error", status, ms: Date.now() - t0 };
    } catch {
      status = 0; // 連不上、太久沒回
    }
  }
  return { r: "retry", status, ms: Date.now() - t0 };
}

/** 推一則給一個裝置；回傳 "ok"、"gone"（訂閱已失效，要刪除）或 "error"。fetcher 可替換（測試用）。 */
export async function sendPush(secret: string | undefined, subject: string, sub: PushSub, msg: PushMessage, fetcher: typeof fetch = fetch): Promise<"ok" | "gone" | "error"> {
  const { r } = await deliverPush(secret, subject, sub, msg, fetcher);
  return r === "retry" ? "error" : r;
}
