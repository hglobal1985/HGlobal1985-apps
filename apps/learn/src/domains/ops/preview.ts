/** 預覽版的入口和出口：打開 /preview 這支手機就看還沒上線的那一版，/preview/off 回正式版（做法在 kernel/preview.ts）。 */
import { colorsOf } from "../../../../../packages/skins/colors.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { previewCookie, previewNow } from "../../kernel/preview.ts";
import { skinAt } from "../core/festivals.ts";

const go = (to: string, on: boolean): Response => new Response(null, { status: 302, headers: { location: to, "set-cookie": previewCookie(on), "cache-control": "no-store" } });
export async function enterPreview(c: Ctx): Promise<Response> {
  if (await previewNow(c.env)) return go(`/?preview=${c.ms}`, true);
  // 現在沒有預覽版：還是記下「我要看預覽版」，之後有新的就自動進去。
  const c1 = colorsOf(await skinAt(c)).light;
  const html = `<!doctype html><html lang="zh-Hant-TW"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>目前沒有預覽版</title>
<style>body{font:17px/1.7 system-ui,"Noto Sans TC",sans-serif;background:${c1.background};color:${c1.text};margin:0;padding:40px 20px}main{max-width:420px;margin:auto}h1{font-size:24px;margin:0 0 8px}a{display:inline-block;margin-top:20px;padding:12px 22px;border-radius:16px;background:${c1.accent};color:#fff;font-weight:700;text-decoration:none}</style>
<main><h1>目前沒有預覽版</h1><p>現在看到的就是正式版。之後有新的預覽版，這支手機打開網站時會自動換過去，畫面最上面會有一條橘色的「預覽版」。</p><a href="/">回到行動大學</a></main></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "set-cookie": previewCookie(true) } });
}
export const leavePreview = (): Response => go("/", false);
