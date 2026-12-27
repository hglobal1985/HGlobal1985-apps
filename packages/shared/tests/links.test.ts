import assert from "node:assert/strict";
import { test } from "node:test";
import { httpsUrl, kindOfFile, kindOfLink, kindOfUrl, linksIn, videoLink } from "../src/index.ts";

test("貼上的影片網址：各種寫法都認得", () => {
  const yt = { type: "youtube", ref: "dQw4w9WgXcQ" };
  for (const s of ["dQw4w9WgXcQ", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s", "youtu.be/dQw4w9WgXcQ?si=abc", "https://m.youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube.com/live/dQw4w9WgXcQ?feature=share", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdefghij123"]) assert.deepEqual(videoLink(s), yt, s);
  assert.deepEqual(videoLink("https://www.youtube.com/playlist?list=PLabcdefghij123"), { type: "youtube-list", ref: "PLabcdefghij123" });
  const id = "1abcdefghij1234567890";
  for (const s of [id, `https://www.ganjingworld.com/zh-TW/video/${id}/title`, `https://www.ganjingworld.com/embed/${id}`]) assert.deepEqual(videoLink(s), { type: "gj", ref: id }, s);
  assert.deepEqual(videoLink(`https://www.ganjingworld.com/playlist/x/${id}`), { type: "gj-list", ref: id });
  assert.deepEqual(videoLink("https://www.ganjingworld.com/s/AbCd123"), { type: "gj-short", ref: "AbCd123" });
  for (const s of ["", "https://example.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/@somebody", "隨便打的字"]) assert.equal(videoLink(s), null, s);
});
test("連結和檔案是哪一種", () => {
  const k = (s: string) => kindOfUrl(httpsUrl(s)!);
  assert.equal(k("docs.google.com/presentation/d/1/edit"), "google_slides");
  assert.equal(k("https://canva.link/abc"), "canva");
  assert.equal(k("https://www.amway.com.tw/ishare/x"), "ishare");
  assert.equal(k("https://notyoutube.com/x"), "web");
  assert.equal(k("https://a.test/file.PDF"), "pdf");
  assert.deepEqual(kindOfFile("講義.PPTX").kind, "ppt");
  assert.deepEqual(kindOfFile("沒有副檔名", "audio/mpeg").kind, "audio");
  assert.equal(kindOfFile("x.xyz", "壞的種類").mime, "application/octet-stream");
});
test("網址：自動補 https，擋掉帶帳密、不是網址的", () => {
  assert.equal(httpsUrl("example.com/a")?.href, "https://example.com/a");
  assert.equal(httpsUrl("http://example.com/")?.protocol, "https:");
  for (const s of ["", "javascript:alert(1)", "https://a:b@example.com", "https://localhost", "有 空白.com", null]) assert.equal(httpsUrl(s), null, String(s));
});
test("一段文字裡挑出網址：一次很多個、夾著說明、影片編號；普通的英文字不算", () => {
  assert.deepEqual(linksIn("第一支 https://youtu.be/dQw4w9WgXcQ\n第二支：https://www.youtube.com/watch?v=abcdefghij1，謝謝"), ["https://youtu.be/dQw4w9WgXcQ", "https://www.youtube.com/watch?v=abcdefghij1"]);
  assert.deepEqual(linksIn("www.canva.com/design/abc （看這個https://example.com/a.）"), ["https://www.canva.com/design/abc", "https://example.com/a"]);
  assert.deepEqual(linksIn("dQw4w9WgXcQ dQw4w9WgXcQ information everything!"), ["dQw4w9WgXcQ"]);
  assert.equal(linksIn(Array.from({ length: 80 }, (_, i) => `https://a.tw/${i}`).join(" ")).length, 50);
});

test("放在 Google 雲端的檔案：來源說是什麼、或名稱帶副檔名的照那個，不看網址長相", () => {
  const k = (url: string, name = "", said?: string) => kindOfLink(httpsUrl(url)!, name, said);
  const deck = "https://docs.google.com/presentation/d/demoFile000001/edit?rtpof=true&sd=true";
  const file = "https://drive.google.com/file/d/demoFile000001/view";
  assert.deepEqual([k(deck, "培訓", "ppt"), k(deck, "培訓.pptx"), k(deck, "培訓")], ["ppt", "ppt", "google_slides"]);
  assert.deepEqual([k(file, "手冊", "pdf"), k(file, "手冊.pdf", "google_drive"), k(file, "手冊")], ["pdf", "pdf", "file"]);
  assert.equal(k("https://drive.google.com/drive/folders/demoFolder000001", "資料夾", "pdf"), "google_drive", "資料夾才用資料夾的圖示");
  assert.deepEqual([k("https://example.com/get?id=1", "報告", "pdf"), k("https://www.youtube.com/watch?v=abcdefghijk", "影片", "pdf")], ["web", "youtube"], "別的網站一律看網址");
});
