/**
 * 還沒綁定的人傳來的照片、影片：LINE 自己只留一陣子，先收進 line-hold/，綁好以後從這裡拿出來存。
 * 七天內沒有綁定就刪掉（clean.ts），他要重新傳一次。
 */
import { iso } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, run } from "../../kernel/db.ts";
import { HttpError } from "../../kernel/http.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { pour } from "../files/blobs.ts";
import { contentOf, sizeIn, typeIn } from "./api.ts";
import { coded } from "./errors.ts";

export const HOLD_DAYS = 7;
export const MAX_TRIES = 6;
/** 比這個大的不在收到的當下存（回完 LINE 以後只剩大約 30 秒），排進背景。 */
export const BIG = 25 * 1024 * 1024;
const keyOf = (message: string, preview = false): string => `line-hold/${message}${preview ? ".preview" : ""}`;

/** 先保留下來的內容，樣子和直接向 LINE 拿的一樣。 */
export async function heldFile(b: Base, message: string, preview = false): Promise<Response | null> {
  const got = await b.env.MEDIA.get(keyOf(message, preview));
  return got && new Response(got.body as BodyInit, { headers: { "content-type": got.httpMetadata?.contentType ?? "", "content-length": String(got.size) } });
}
export const dropHeld = async (b: Base, messages: readonly string[]): Promise<void> => {
  if (messages.length) await b.env.MEDIA.delete(messages.flatMap((m) => [keyOf(m), keyOf(m, true)]));
};

/** 收好一則。quick＝剛收到、時間不多：大的排進背景。 */
export async function holdOne(b: Base, id: string, quick = false): Promise<void> {
  const x = await row<{ kind: string; bytes: number; tries: number }>(
    b.db, `UPDATE line_inbox SET tries = tries + 1, updated_at = ? WHERE message_id = ? AND state = 'hold' AND held = 0 AND kind <> 'text' AND tries < ${MAX_TRIES} RETURNING kind, bytes, tries`, iso(), id,
  );
  if (!x) return;
  const note = (state: "hold" | "fail", text: string) => run(b.db, "UPDATE line_inbox SET state = ?, note = ?, updated_at = ? WHERE message_id = ?", state, text, iso(), id);
  const later = () => enqueue(b, { kind: "line.hold", key: `line.hold:${id}`, payload: { id } });
  if (quick && x.bytes > BIG) return later();
  const res = await contentOf(b.env, id).catch(() => null);
  if (res?.status === 404 || res?.status === 410) return void (await note("fail", coded("E02", "LINE 已經不保留這個檔案了，請重新傳一次")));
  if (res?.status !== 200 || !res.body) return void (await note("hold", coded("E05", `LINE 的內容還沒準備好（${res?.status ?? "連不上"}）`)));
  if (quick && sizeIn(res) > BIG) {
    await res.body.cancel().catch(() => undefined);
    return later();
  }
  try {
    await pour(b, keyOf(id), res.body as ReadableStream<Uint8Array>, typeIn(res), (await b.settings("locker")).fileMaxMb * 1024 * 1024);
  } catch (e) {
    const big = e instanceof HttpError && e.code === "too_big";
    return void (await note(big ? "fail" : "hold", coded(big ? "E03" : "E05", e instanceof Error ? e.message : "讀不到內容")));
  }
  const pic = x.kind === "video" ? await contentOf(b.env, id, true).catch(() => null) : null;
  if (pic?.status === 200) await b.env.MEDIA.put(keyOf(id, true), await pic.arrayBuffer(), { httpMetadata: { contentType: "image/jpeg" } });
  // 內容存好了才算保留好：還沒綁定時重來一次也不怕；剛好這時候綁好了，補存那一邊會直接向 LINE 拿。
  if (!(await run(b.db, "UPDATE line_inbox SET held = 1, note = '', updated_at = ? WHERE message_id = ? AND held = 0 AND state = 'hold'", iso(), id))) await dropHeld(b, [id]);
}
