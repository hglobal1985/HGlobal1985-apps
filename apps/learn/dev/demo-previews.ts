/** 示範資料專用（正式站沒有）：一份讀好的簡報（和影片放在同一筆）、一份 PDF 講義、正在排隊的、沒做成的。 */
import { gramsOf } from "../src/domains/speech/find.ts";
import { st, type Stmt, write } from "../src/kernel/db.ts";
import type { Env } from "../src/kernel/env.ts";
import { iso } from "../src/shared.ts";

const H = (n: number): string => String(n).padStart(2, "0").repeat(32);
type Demo = { hash: string; key: string; ext: string; type: string; cover: number; text: number; pages?: [string, ...string[]][]; why?: string; ago?: number };
const DECK: [string, ...string[]][] = [
  ["成功八步：第一步 列名單\n名單是生意的起點\n先寫 100 個人的名字，不要預先判斷誰會參加", "名單範本：姓名、電話、怎麼認識的、多久聯絡一次"],
  ["第二步 邀約\n先關心、再分享\n一次只約一件事\n約好時間和地點，前一天再提醒一次"],
  ["第三步 說明計畫\n講自己的故事比講制度重要\n留時間讓對方問問題", "二八法則圖表：說的人講兩成、聽的人講八成"],
  ["第四步 跟進\n48 小時內聯絡\n把對方的問題寫下來，下一次見面先回答"],
];
const NOTE: [string, ...string[]][] = [
  ["十一月讀書會講義\n這個月讀《人性的弱點》第三章。\n每個人準備一個自己的小故事，三分鐘。"],
  ["讀書會怎麼帶\n一、先問大家這禮拜最有感覺的一句話。\n二、輪流講，不打斷。\n三、最後每個人說一件明天就可以做的事。"],
];
const LIST: Demo[] = [
  { hash: H(11), key: "blob/up/demo-deck.pptx", ext: "pptx", type: "application/vnd.openxmlformats-officedocument.presentationml.presentation", cover: 1, text: 1, pages: DECK },
  { hash: H(12), key: "file/demo/nov.pdf", ext: "pdf", type: "application/pdf", cover: 1, text: 1, pages: NOTE },
  { hash: H(13), key: "file/demo/a.pdf", ext: "pdf", type: "application/pdf", cover: 0, text: 0, ago: 3 },
  { hash: H(14), key: "blob/up/demo-old.ppt", ext: "ppt", type: "application/vnd.ms-powerpoint", cover: -2, text: -2, why: "檔案打不開（可能壞掉或有密碼）", ago: 2000 },
];
export async function seedPreviews(env: Env): Promise<void> {
  const db = env.DB;
  const at = (min = 60): string => iso(Date.now() - min * 60_000);
  const file = (id: string, lesson: string, name: string, x: Demo): Stmt =>
    st(db, "INSERT OR REPLACE INTO attachments (id, lesson_id, main, pos, name, kind, type, file_key, hash, size, content_type, by_id, created_at) VALUES (?, ?, 0, 5, ?, 'file', 'ppt', ?, ?, 2400000, ?, '', ?)", id, lesson, name, x.key, x.hash, x.type, at());
  let find = 0;
  await write(db, [
    ...LIST.map((x) => st(db, "INSERT OR IGNORE INTO blobs (hash, key, bytes, type, by_id, created_at) VALUES (?, ?, 2400000, ?, '', ?)", x.hash, x.key, x.type, at(x.ago))),
    ...LIST.map((x) => st(db, "INSERT OR REPLACE INTO previews (hash, ext, cover, text, pages, cover_why, text_why, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", x.hash, x.ext, x.cover, x.text, x.pages?.length ?? 0, x.why ?? "", x.why ?? "", at(x.ago))),
    ...LIST.flatMap((x) => (x.pages ?? []).flatMap(([text, ...pics], i) => [
      st(db, "INSERT INTO preview_find (rowid, words) VALUES (?, ?)", ++find, gramsOf([text, ...pics].join("\n")).join(" ")),
      st(db, "INSERT OR REPLACE INTO preview_pages (hash, page, text, find_id) VALUES (?, ?, ?, ?)", x.hash, i + 1, text, find),
      ...pics.flatMap((t, pos) => {
        const pic = `${x.hash.slice(0, 36)}${i}${pos}00`;
        return [st(db, "INSERT OR REPLACE INTO preview_pics (hash, page, pos, pic) VALUES (?, ?, ?, ?)", x.hash, i + 1, pos, pic), st(db, "INSERT OR REPLACE INTO pic_texts (pic, state, text, tries, at) VALUES (?, 'done', ?, 1, ?)", pic, t, at())];
      }),
    ])),
    file("f-deck", "l-n1", "成功八步.pptx", LIST[0]!),
    file("f-old", "l-n2", "以前的簡報.ppt", LIST[3]!),
    st(db, "UPDATE attachments SET hash = (SELECT hash FROM blobs WHERE key = attachments.file_key) WHERE hash IS NULL AND file_key IN ('file/demo/nov.pdf', 'file/demo/a.pdf')"),
  ]);
}
