/* global Response, URL */
/**
 * 搬檔案用的臨時小程式：把舊檔案桶的檔案一個一個抄到新檔案桶（只抄，不刪、不改舊的）。
 * 由 copy.mjs 部署、叫它做事、做完刪掉。沒有對的通關密語就什麼都不做。
 */
const slim = (o) => ({ key: o.key, size: o.size, etag: o.etag });

export default {
  async fetch(req, env) {
    if (!env.TOKEN || req.headers.get("x-token") !== env.TOKEN) return new Response("沒有", { status: 404 });
    const url = new URL(req.url);
    const which = url.searchParams.get("which") === "new" ? env.NEW : env.OLD;
    if (req.method === "GET") {
      const r = await which.list({ limit: 1000, cursor: url.searchParams.get("cursor") || undefined, prefix: url.searchParams.get("prefix") || undefined });
      return Response.json({ list: r.objects.map(slim), cursor: r.truncated ? r.cursor : "" });
    }
    const { keys } = await req.json();
    const out = [];
    const queue = [...keys];
    const one = async () => {
      for (let key = queue.shift(); key !== undefined; key = queue.shift()) {
        try {
          const o = await env.OLD.get(key);
          if (!o) {
            out.push({ key, gone: true });
            continue;
          }
          const put = await env.NEW.put(key, o.body, { httpMetadata: o.httpMetadata, customMetadata: o.customMetadata });
          out.push({ ...slim(o), ok: put?.size === o.size });
        } catch (e) {
          out.push({ key, error: String(e?.message ?? e) });
        }
      }
    };
    await Promise.all([one(), one(), one()]);
    return Response.json(out);
  },
};
