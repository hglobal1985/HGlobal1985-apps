/**
 * 跟著程式一起部署的幾個檔：畫頁面要的 shell.json、離線程式 sw.js（和關掉它的 sw-off.js）、加到主畫面的設定檔。
 * 它們一定要和程式同一版（換回上一版時也跟著換回去），所以包在程式裡，不放檔案桶。內容由 scripts/pack.mjs 產生。
 */
import type { ServiceBinding } from "../shared.ts";

const TYPES: Record<string, string> = { json: "application/json; charset=utf-8", js: "text/javascript; charset=utf-8", webmanifest: "application/manifest+json; charset=utf-8" };

export const packedFiles = (files: Record<string, string>): ServiceBinding => ({
  fetch: async (input) => {
    const path = new URL(typeof input === "string" ? input : input.url).pathname;
    const body = files[path];
    if (body === undefined) return new Response("沒有這個檔案", { status: 404 });
    return new Response(body, { headers: { "content-type": TYPES[path.split(".").pop()!] ?? "text/plain; charset=utf-8" } });
  },
});
