/** 聊天測試共用的起手式：整套網站＋假的手機通知，再加幾個常用的動作。 */
import assert from "node:assert/strict";
import { fakeOutside } from "../dev/outside.ts";
import { patience } from "../src/domains/chat/post.ts";
import { type WorldOptions, world } from "./world.ts";

patience.look = 5;
export async function start(more: WorldOptions = {}) {
  const o = await fakeOutside();
  const w = await world({ ...more, env: { ...(o.env as object), ...more.env } });
  const say = async (who: string, id: number, text: string, extra: object = {}) => {
    const r = await w.as(who).post(`/chat/${id}/send`, { items: [{ text }], ...extra });
    await w.drain();
    return r;
  };
  const open = async (who: string, to: string, extra: object = {}): Promise<number> => (await w.as(who).post("/chat/open", { to, ...extra })).body.id;
  const list = async (who: string, q = "") => (await w.as(who).get(`/chat${q}`)).body;
  /** 這位開了手機通知。 */
  const phone = async (who: string, host?: string) => {
    const r = await w.as(who).post("/push/devices", await o.device(1, host));
    assert.equal(r.status, 200, JSON.stringify(r.body));
  };
  return Object.assign(w, { o, say, open, list, phone });
}
