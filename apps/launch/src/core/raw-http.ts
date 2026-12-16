// 自己讀 HTTP 回應的最小下載工具（杜杜龍 2026-12-17）。
// 為什麼需要：YouTube 取得聲音的下載主機，回應格式不太標準；Cloudflare 內建的 fetch 很嚴格，一律把它當成壞掉（回「error code: 502」），
// 但瀏覽器照樣能下載。這裡改用最底層的連線（cloudflare:sockets）自己送出請求、自己讀回應，容忍度和瀏覽器差不多。
// 只做下載需要的：GET、https、跟著轉址、Content-Length／chunked／讀到對方關閉為止。

export type RawResponse = { status: number; headers: Record<string, string>; /** 回應的開頭（狀態列＋標頭，前 300 個字），記錄用。 */ head: string; body: ReadableStream<Uint8Array> };

const dec = new TextDecoder();
const join = (a: Uint8Array, b: Uint8Array) => {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
};
const find = (buf: Uint8Array, seq: number[], from = 0) => {
  outer: for (let i = from; i <= buf.length - seq.length; i++) {
    for (let j = 0; j < seq.length; j++) if (buf[i + j] !== seq[j]) continue outer;
    return i;
  }
  return -1;
};

/** 把連線讀到的位元組解成一個 HTTP 回應（body 是還沒讀完的串流）。讀不到完整的標頭回 null。 */
export async function parseHttp(reader: ReadableStreamDefaultReader<Uint8Array>, close: () => void = () => undefined): Promise<RawResponse | { status: 0; head: string }> {
  let buf: Uint8Array = new Uint8Array(0);
  let end = -1;
  while (end < 0 && buf.length < 65536) {
    const { value, done } = await reader.read();
    if (done) break;
    buf = join(buf, value);
    end = find(buf, [13, 10, 13, 10]);
  }
  if (end < 0) return (close(), { status: 0, head: dec.decode(buf.subarray(0, 300)) });
  const headText = dec.decode(buf.subarray(0, end));
  const lines = headText.split("\r\n");
  const status = Number(/^HTTP\/1\.[01] (\d{3})/.exec(lines[0] ?? "")?.[1] ?? 0);
  const headers: Record<string, string> = {};
  for (const l of lines.slice(1)) {
    const i = l.indexOf(":");
    if (i > 0) headers[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim();
  }
  let rest: Uint8Array = buf.subarray(end + 4);
  // 再要一些位元組接在 rest 後面；對方關閉了回 false
  const more = async () => {
    const { value, done } = await reader.read();
    if (done) return false;
    rest = rest.length ? join(rest, value) : value;
    return true;
  };
  const chunked = /chunked/i.test(headers["transfer-encoding"] ?? "");
  const total = !chunked && /^\d+$/.test(headers["content-length"] ?? "") ? Number(headers["content-length"]) : null;
  async function* pieces(): AsyncGenerator<Uint8Array> {
    if (chunked) {
      for (;;) {
        let nl = find(rest, [13, 10]);
        while (nl < 0) {
          if (!(await more())) return;
          nl = find(rest, [13, 10]);
        }
        let size = parseInt(dec.decode(rest.subarray(0, nl)).split(";")[0]!.trim(), 16);
        rest = rest.subarray(nl + 2);
        if (!(size > 0)) return;
        while (size > 0) {
          if (!rest.length && !(await more())) return;
          const take = rest.subarray(0, size);
          rest = rest.subarray(take.length);
          size -= take.length;
          if (take.length) yield take;
        }
        while (rest.length < 2) if (!(await more())) return;
        rest = rest.subarray(2);
      }
    }
    let left = total ?? Infinity;
    for (;;) {
      if (rest.length) {
        const take = rest.subarray(0, Math.min(rest.length, left));
        rest = new Uint8Array(0);
        left -= take.length;
        if (take.length) yield take;
      }
      if (left <= 0 || !(await more())) return;
    }
  }
  const it = pieces();
  const body = new ReadableStream<Uint8Array>({
    async pull(c) {
      try {
        const { value, done } = await it.next();
        if (done) (c.close(), close());
        else c.enqueue(value);
      } catch (e) {
        close();
        c.error(e);
      }
    },
    cancel() {
      close();
    },
  });
  return { status, headers, head: headText.slice(0, 300), body };
}

/** 用最底層的連線下載一個 https 網址（跟著轉址，最多 4 次）。 */
export async function rawGet(url: string, headers: Record<string, string>, hops = 0): Promise<RawResponse | { status: 0; head: string }> {
  const u = new URL(url);
  if (u.protocol !== "https:") return { status: 0, head: "只支援 https 網址" };
  // @ts-expect-error 這個模組只存在 Cloudflare 的執行環境（本機測試不會走到這裡）
  const { connect } = (await import("cloudflare:sockets")) as { connect: (a: { hostname: string; port: number }, o: { secureTransport: string; allowHalfOpen: boolean }) => { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array>; close: () => Promise<void> } };
  const sock = connect({ hostname: u.hostname, port: Number(u.port) || 443 }, { secureTransport: "on", allowHalfOpen: false });
  const close = () => void sock.close().catch(() => undefined);
  const w = sock.writable.getWriter();
  const req = [`GET ${u.pathname}${u.search} HTTP/1.1`, `Host: ${u.host}`, ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`), "Accept-Encoding: identity", "Connection: close", "", ""].join("\r\n");
  await w.write(new TextEncoder().encode(req));
  w.releaseLock();
  const r = await parseHttp(sock.readable.getReader(), close);
  if (r.status >= 301 && r.status <= 308 && "headers" in r && r.headers.location && hops < 4) {
    await r.body.cancel().catch(() => undefined);
    return rawGet(new URL(r.headers.location, url).href, headers, hops + 1);
  }
  return r;
}
