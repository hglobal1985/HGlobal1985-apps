/** 測分享預覽卡用：打開網址，看伺服器畫的頁面最上面寫什麼。 */
import type { ShellAssets } from "../src/shell/types.ts";
import { type World, type WorldOptions, world } from "./world.ts";

export const SHELL: ShellAssets = { v: "test", css: "", js: "/*js*/", frameCss: "", frameJs: "/*frame*/", head: "/*head*/", guide: "/*guide*/", hashes: ["sha256-x"], stage: "/_hg/stage.js", hls: "/_hg/hls.js", app: { js: ["/_expo/static/js/web/entry-0123456789abcdef.js"], css: [], pages: [] } };
export const worldWithPages = (o: WorldOptions = {}): Promise<World> => world({ ...o, files: { "/shell.json": SHELL, ...o.files } });
export type Card = { status: number; to: string | null; title: string; about: string; image: string | null };
export async function cardOf(w: World, path: string, who = "guest"): Promise<Card> {
  const res = await w.as(who).raw(path);
  const html = await res.text();
  const tag = (p: string) => new RegExp(`property="og:${p}" content="([^"]*)"`).exec(html)?.[1]?.replaceAll("&amp;", "&");
  return { status: res.status, to: res.headers.get("location"), title: tag("title") ?? "", about: tag("description") ?? "", image: tag("image") ?? null };
}
