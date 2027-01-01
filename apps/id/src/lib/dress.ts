/**
 * 登入的那幾頁跟著節日佈景換樣子（杜杜龍 2026-12-27）。現在是哪一款問行動大學（公開的 /api/v3/skins/now），問到的記五分鐘。
 * 登入永遠最重要：問不到、太慢、看不懂，一律用平常的樣子；只有真的要畫網頁時才問，轉來轉去的那幾步完全不等。
 */
import { isSkin, type SkinId } from "../../../../packages/shared/src/festival.ts";
import { SITES } from "../../../../packages/shared/src/sites.ts";
import { doorOf } from "../../../../packages/skins/door.ts";
import { stripMeta } from "../../../../packages/skins/strip.ts";
import type { Ctx } from "../env.ts";

const KEEP = 5 * 60_000;
/** 最多等多久；第一次問才會等。 */
const PATIENCE = 500;
type Known = { skin: SkinId; to: number; at: number };
let known: Known | null = null;
let asking: Promise<void> | null = null;
export const forgetSkin = (): void => void (known = asking = null);

function ask(c: Ctx): Promise<void> {
  asking ??= c
    .fetch(`${SITES.learn}/api/v3/skins/now`, { signal: AbortSignal.timeout(PATIENCE) })
    .then(async (res) => {
      const { now } = (res.ok ? await res.json() : {}) as { now?: { skin?: unknown; to?: unknown } | null };
      known = { skin: isSkin(now?.skin) ? now.skin : "classic", to: Date.parse(String(now?.to)) || Infinity, at: c.now.getTime() };
    })
    // 這次沒有回答：先照上次知道的，過五分鐘再問，不要每一頁都等。
    .catch(() => void (known = { skin: known?.skin ?? "classic", to: known?.to ?? Infinity, at: c.now.getTime() }))
    .finally(() => void (asking = null));
  return asking;
}
async function skinNow(c: Ctx): Promise<SkinId> {
  const now = c.now.getTime();
  if (!known) await ask(c);
  else if (now - known.at > KEEP) c.after(ask(c));
  return known && now < known.to ? known.skin : "classic";
}
/** 是網頁才換；內容、按鈕、網址都不動，只加上那一款的樣式和背景、手機最上面那一條的顏色。 */
export async function dressed(c: Ctx, res: Response, url = ""): Promise<Response> {
  if (!res.headers.get("content-type")?.startsWith("text/html")) return res;
  // 後台「節日佈景」的試用：網址帶 ?skin= 就看那一款，只影響這一次打開的這一頁。
  const asked = url && new URL(url).searchParams.get("skin");
  const skin = isSkin(asked) ? asked : await skinNow(c);
  const door = doorOf(skin);
  const nonce = /style-src 'nonce-([\w-]+)'/.exec(res.headers.get("content-security-policy") ?? "")?.[1];
  if (!door || !nonce) return res;
  const html = await res.text();
  return new Response(html.replace(stripMeta("classic"), stripMeta(skin)).replace("</head>", () => `<style nonce="${nonce}">${door.css}</style></head>`).replace(/<body[^>]*>/, (b) => b + door.html), res);
}
