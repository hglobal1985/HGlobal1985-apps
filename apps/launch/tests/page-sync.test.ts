import assert from "node:assert/strict";
import { test } from "node:test";
import type { Env } from "../src/d1.ts";
import { setAutoSync } from "../src/drive-sync.ts";
import { pageFileTitle, parsePageFiles, processWeeklyPageSyncs, runPageSync } from "../src/page-sync.ts";
import { createTestDb } from "./sqlite-d1.ts";

const PAGE = "https://www.example.org/OnePage.aspx?mid=66&id=413";
const link = (uid: number, name: string) => `<li><a href="http://www.example.org/UploadURL.aspx?uid=${uid}&amp;ApName=ContentDescFile" title="${name}(pdf檔) (另開新視窗)" target="_blank">${name}</a></li>`;
const html = (rows: string[]) => `<html><body><a href="/About.aspx">關於我們</a><a href="javascript:void(0)">列印</a><ul>${rows.join("")}</ul><a href="mailto:a@example.org">聯絡</a><a href="/files/簡章.docx">下載簡章</a></body></html>`;

test("同步網頁檔案：檔名變教材名稱、只抓檔案連結、一律 https、同名只留一個", () => {
  assert.equal(pageFileTitle("112年度報告_20260211185509.pdf"), "112年度報告");
  assert.equal(pageFileTitle("活動簡報.PPTX"), "活動簡報");
  assert.equal(pageFileTitle("2026 年度計畫.pdf"), "2026 年度計畫"); // 開頭的年份不是時間戳，不去掉
  const files = parsePageFiles(html([link(930, "112年度報告_20260211185509.pdf"), link(931, "111年度報告_20260211185514.pdf"), link(999, "112年度報告_20260301000000.pdf")]), PAGE);
  assert.deepEqual(files.map((f) => f.title), ["112年度報告", "111年度報告", "簡章"]);
  assert.equal(files[0]!.url, "https://www.example.org/UploadURL.aspx?uid=930&ApName=ContentDescFile");
  assert.equal(files[2]!.url, "https://www.example.org/files/%E7%B0%A1%E7%AB%A0.docx"); // 相對網址補成完整網址
  assert.deepEqual(parsePageFiles("<a href='/x'>沒有檔案</a>", PAGE), []);
});

test("同步網頁檔案：新檔案放進區塊最前面、再按不重複、官方換網址會更新、別的來源同名不動", async () => {
  const db = createTestDb();
  const env: Env = { DB: db };
  const run = (sql: string, ...v: unknown[]) => db.prepare(sql).bind(...v).run();
  await run("INSERT INTO courses (id, title, status) VALUES ('c1', '希望工場', 'published')");
  await run("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, kind) VALUES ('other', 'c1', 1, '其他', 0, 'demo', 'section')");
  await run("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, kind) VALUES ('m0', 'c1', 2, '簡章', 0, 'demo', 'material')");
  await run("INSERT INTO lesson_attachments (id, lesson_id, course_id, name, kind, link_url, att_type, created_by) VALUES ('a0', 'm0', 'c1', '簡章', 'link', 'https://drive.google.com/file/d/XYZ/view', 'google_drive', 'u')");
  await run("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, kind) VALUES ('blk', 'c1', 3, '年度報告', 0, 'demo', 'section')");
  await run("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, kind) VALUES ('old', 'c1', 4, '舊教材', 0, 'demo', 'material')");
  await run("INSERT INTO page_syncs (id, url, course_id, block_id) VALUES ('p1', ?, 'c1', 'blk')", PAGE);
  let rows = [link(930, "112年度報告_20260211185509.pdf"), link(931, "111年度報告_20260211185514.pdf")];
  let status = 200;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(html(rows), { status })) as typeof fetch;
  try {
    const a = await runPageSync(env, "p1");
    assert.equal(a.imported, 2); // 「簡章」已經有同名教材（別的來源），不重複加
    assert.equal(a.total, 3);
    const order = async () => (await db.prepare("SELECT title FROM lessons WHERE course_id = 'c1' ORDER BY position").all<{ title: string }>()).results.map((r) => r.title);
    assert.deepEqual(await order(), ["其他", "簡章", "年度報告", "112年度報告", "111年度報告", "舊教材"]);
    const att = await db.prepare("SELECT a.link_url AS url, a.att_type AS t, a.kind FROM lesson_attachments a JOIN lessons l ON l.id = a.lesson_id WHERE l.title = '112年度報告'").first<{ url: string; t: string; kind: string }>();
    assert.equal(att?.url, "https://www.example.org/UploadURL.aspx?uid=930&ApName=ContentDescFile");
    assert.equal(att?.kind, "link");
    assert.equal(att?.t, "pdf");
    // 再按一次：不重複
    const b = await runPageSync(env, "p1");
    assert.equal(b.imported, 0);
    assert.equal((await order()).length, 6);
    // 官方多了一份新的、舊的重新上傳（網址換了）：新的放最前面，舊的只換連結；別的來源同名的「簡章」連結不動
    rows = [link(950, "113年度報告_20270210101010.pdf"), link(960, "112年度報告_20270210101011.pdf"), link(931, "111年度報告_20260211185514.pdf")];
    const c = await runPageSync(env, "p1");
    assert.equal(c.imported, 1);
    assert.deepEqual(await order(), ["其他", "簡章", "年度報告", "113年度報告", "112年度報告", "111年度報告", "舊教材"]);
    const again = await db.prepare("SELECT a.link_url AS url FROM lesson_attachments a JOIN lessons l ON l.id = a.lesson_id WHERE l.title = '112年度報告'").first<{ url: string }>();
    assert.match(again!.url, /uid=960/);
    assert.equal((await db.prepare("SELECT link_url AS url FROM lesson_attachments WHERE id = 'a0'").first<{ url: string }>())?.url, "https://drive.google.com/file/d/XYZ/view");
    const sync = await db.prepare("SELECT last_total, last_imported, last_synced_at FROM page_syncs WHERE id = 'p1'").first<{ last_total: number; last_imported: number; last_synced_at: string }>();
    assert.equal(sync?.last_total, 4);
    assert.equal(sync?.last_imported, 1);
    // 對方網站掛了：不新增、不刪除，只記下原因
    status = 503;
    const d = await runPageSync(env, "p1");
    assert.equal(d.imported, 0);
    assert.match(d.note, /503/);
    assert.equal((await order()).length, 7);
    // 每週自動：只跑超過期限沒檢查的
    status = 200;
    assert.equal(await processWeeklyPageSyncs(db, env, "2000-01-01T00:00:00.000Z"), 0);
    assert.equal(await processWeeklyPageSyncs(db, env, "2999-01-01T00:00:00.000Z"), 1);
    await setAutoSync(db, true);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("同步網頁檔案：https 連不上就改用 http 再試；都連不上只記下原因，隔天再試", async () => {
  const db = createTestDb();
  const env: Env = { DB: db };
  await db.prepare("INSERT INTO courses (id, title, status) VALUES ('c1', '希望工場', 'published')").run();
  await db.prepare("INSERT INTO page_syncs (id, url, course_id, block_id) VALUES ('p1', ?, 'c1', '')").bind(PAGE).run();
  const realFetch = globalThis.fetch;
  const seen: string[] = [];
  let httpOk = false;
  globalThis.fetch = (async (u: string | URL | Request) => {
    seen.push(String(u));
    if (String(u).startsWith("https://") || !httpOk) throw new DOMException("The operation timed out", "TimeoutError");
    return new Response(html([link(930, "112年度報告_20260211185509.pdf")]), { status: 200 });
  }) as typeof fetch;
  try {
    const a = await runPageSync(env, "p1");
    assert.equal(a.imported, 0);
    assert.match(a.note, /連不上這個網頁.*TimeoutError/);
    assert.deepEqual(seen.map((x) => x.slice(0, 5)), ["https", "http:"]);
    // 剛試過：不會馬上重試；超過一天沒讀到檔案的才再試
    assert.equal(await processWeeklyPageSyncs(db, env, "2000-01-01T00:00:00.000Z"), 0);
    await db.prepare("UPDATE page_syncs SET last_synced_at = ? WHERE id = 'p1'").bind(new Date(Date.now() - 2 * 86_400_000).toISOString()).run();
    httpOk = true;
    assert.equal(await processWeeklyPageSyncs(db, env, "2000-01-01T00:00:00.000Z"), 1);
    const row = await db.prepare("SELECT a.link_url AS url FROM lesson_attachments a WHERE a.course_id = 'c1'").first<{ url: string }>();
    assert.equal(row?.url, "https://www.example.org/UploadURL.aspx?uid=930&ApName=ContentDescFile", "存的連結仍是 https");
  } finally {
    globalThis.fetch = realFetch;
  }
});
