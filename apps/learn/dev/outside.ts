/**
 * 假的外面世界：手機推播服務、寄信、LINE、別的網站。本機和測試都用這一份，什麼都不會真的送出去。
 *   const o = await fakeOutside();                       // 之後 net.fetch 都走假的
 *   const w = await world({ env: o.env });
 *   o.pushes  收到的推播（已經解開）    o.mails  寄出去的信    o.calls  其他連出去的請求
 */
import { net } from "../src/kernel/net.ts";

const b64u = (b: ArrayBuffer | Uint8Array): string => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString("base64url");
const te = new TextEncoder();
type Keys = CryptoKeyPair;
export type Pushed = { url: string; title: string; body: string; link: string; [k: string]: unknown };
export type Mailed = { to: string; subject: string; text: string; html: string; headers?: Record<string, string> };
export type Call = { url: URL; method: string; headers: Headers; body: string; json: any };
type Answer = (c: Call) => Response | Promise<Response> | null | undefined;

/** 瀏覽器那一端：解開推播的內容（RFC 8291）。 */
async function open(body: Uint8Array, keys: Keys, auth: Uint8Array): Promise<string> {
  const salt = body.slice(0, 16);
  const len = body[20]!;
  const from = body.slice(21, 21 + len);
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", from, { name: "ECDH", namedCurve: "P-256" }, false, []) }, keys.privateKey, 256);
  const mine = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey));
  const hkdf = async (ikm: ArrayBuffer | Uint8Array, s: Uint8Array, info: Uint8Array, bits: number) =>
    new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: s as BufferSource, info: info as BufferSource }, await crypto.subtle.importKey("raw", ikm as BufferSource, "HKDF", false, ["deriveBits"]), bits));
  const ikm = await hkdf(shared, auth, Buffer.concat([te.encode("WebPush: info\0"), mine, from]), 256);
  const cek = await hkdf(ikm, salt, te.encode("Content-Encoding: aes128gcm\0"), 128);
  const nonce = await hkdf(ikm, salt, te.encode("Content-Encoding: nonce\0"), 96);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce as BufferSource }, await crypto.subtle.importKey("raw", cek as BufferSource, "AES-GCM", false, ["decrypt"]), body.slice(21 + len)));
  return new TextDecoder().decode(plain.slice(0, plain.lastIndexOf(2)));
}

export async function fakeOutside() {
  const keys = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as Keys;
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const sign = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as Keys;
  const pushes: Pushed[] = [];
  const mails: Mailed[] = [];
  const calls: Call[] = [];
  const answers: Answer[] = [];
  const o = {
    pushes, mails, calls,
    /** 推播服務回什麼；預設 201（收下了）。 */
    pushStatus: (_url: string): number => 201,
    /** 寄信服務丟出的錯誤代碼；null＝正常寄出。 */
    mailError: null as string | null,
    /** 自己加：這個網址要回什麼（回 null＝不是這一支）。後加的先問。 */
    on: (a: Answer) => void answers.unshift(a),
    /** 一支手機的登記資料。 */
    device: async (n = 1, host = "fcm.googleapis.com/fcm/send") => ({ endpoint: `https://${host}/device-${n}`, keys: { p256dh: b64u(await crypto.subtle.exportKey("raw", keys.publicKey)), auth: b64u(auth) } }),
    env: {
      VAPID_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey("jwk", sign.privateKey)),
      EMAIL_FROM: "demo@example.com",
      EMAIL: {
        send: async (m: Mailed & { from: unknown }) => {
          if (o.mailError) throw Object.assign(new Error("寄信服務說不行"), { code: o.mailError });
          mails.push(m);
          return { messageId: String(mails.length) };
        },
      },
    } as Record<string, unknown>,
  };
  net.fetch = async (input, init = {}) => {
    // 本機試微信影片時，NAS 的小程式是真的。
    if (process.env.NAS_URL && String(input).startsWith(process.env.NAS_URL)) return fetch(input, init);
    const url = new URL(input);
    const headers = new Headers(init.headers);
    if (headers.get("content-encoding") === "aes128gcm") {
      const status = o.pushStatus(url.href);
      if (status < 300) pushes.push({ ...(JSON.parse(await open(new Uint8Array(init.body as Uint8Array), keys, auth)) as Pushed), url: url.href });
      return new Response(null, { status });
    }
    const body = typeof init.body === "string" ? init.body : "";
    let json: unknown = null;
    try {
      json = body ? JSON.parse(body) : null;
    } catch {
      /* 不是 JSON */
    }
    const call: Call = { url, method: init.method ?? "GET", headers, body, json };
    calls.push(call);
    for (const a of answers) {
      const r = await a(call);
      if (r) return r;
    }
    return new Response("假的外面世界：沒有這一支", { status: 404 });
  };
  return o;
}
export type Outside = Awaited<ReturnType<typeof fakeOutside>>;
