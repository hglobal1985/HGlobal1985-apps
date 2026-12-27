/** 「用寰宇帳號登入」的網站（oauth_clients）：是不是登記過的、可以拿到什麼、鑰匙對不對。 */
import { appOf } from "../apps.ts";
import type { Ctx } from "../env.ts";
import { hashSecret, same } from "../lib/crypto.ts";
import { row } from "../lib/db.ts";

export type Client = { id: string; secret: string | null; returns: string[]; leaves: string[]; scopes: string[]; /** 後台有登記成一款 App（「我的 App」才列得出來）。 */ listed: boolean };
/** 最多給固定編號、名字、大頭照、登入信箱；信箱只有登記裡寫了 email 的才給（現在只有繁星回聲，杜杜龍 2026-12-27）。登記裡寫了別的也不給。 */
const GIVES = ["openid", "profile", "email"];
const list = (json: string): string[] => (JSON.parse(json) as unknown[]).filter((x): x is string => typeof x === "string");

/** 沒登記、停用、暫停都回 null（外面只看得到「登入要求無效」，分不出是哪一種）。 */
export async function clientOf(c: Ctx, id: string | null | undefined): Promise<Client | null> {
  if (!id || id.length > 64) return null;
  const [x, app] = await Promise.all([
    row<{ id: string; secret_hash: string | null; returns_json: string; leaves_json: string; scopes_json: string }>(c.vault, "SELECT id, secret_hash, returns_json, leaves_json, scopes_json FROM oauth_clients WHERE id = ? AND state = 'on'", id),
    appOf(c, id),
  ]);
  if (!x || (app && app.state !== "on")) return null;
  return { id: x.id, secret: x.secret_hash, returns: list(x.returns_json), leaves: list(x.leaves_json), scopes: list(x.scopes_json).filter((s) => GIVES.includes(s)), listed: !!app };
}
export const words = (s: string | null | undefined): string[] => [...new Set((s ?? "").split(/\s+/).filter(Boolean))];

/** 換憑證時認出是哪個網站。有發過密碼的一定要帶對；沒發過的（網頁、手機程式）靠 PKCE。null＝認不出來。 */
export async function clientFrom(c: Ctx, form: Map<string, string>, authorization: string | null): Promise<Client | "mismatch" | null> {
  let [id, secret] = [form.get("client_id"), form.get("client_secret")];
  if (authorization?.startsWith("Basic ")) {
    try {
      const text = atob(authorization.slice(6).trim());
      const at = text.indexOf(":");
      if (at < 0) return null;
      const said = decodeURIComponent(text.slice(0, at));
      if (id && id !== said) return "mismatch";
      [id, secret] = [said, decodeURIComponent(text.slice(at + 1))];
    } catch {
      return null;
    }
  }
  const x = await clientOf(c, id);
  if (!x) return null;
  if (!x.secret) return secret === undefined ? x : null;
  return secret && same(await hashSecret(secret), x.secret) ? x : null;
}
