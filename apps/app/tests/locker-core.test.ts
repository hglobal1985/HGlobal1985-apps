import assert from "node:assert/strict";
import { test } from "node:test";
import type { LockerFile, LockerFolder, LockerView } from "@shared/locker.ts";
import { change, dropDir, flipSort, lineOf, lockerPath, menuWhy, monthsAround, ofTab, putIn, sharePath, sortFiles, tabOf, takeOut, tileRows, treeOf, under, wayTo, zoomOf } from "../src/features/locker/core.ts";

let n = 0;
const file = (o: Partial<LockerFile> = {}): LockerFile => ({
  id: `f${++n}`, kind: "image", name: "照片.jpg", folder: "", owner: "m1", code: `2026-a${n}`, thumb: null, bytes: 100, width: 0, height: 0, seconds: 0, level: "public", source: "upload", at: "2026-12-01T00:00:00.000Z", day: "2026-12-01", ...o,
});
const dir = (id: string, parent = "", name = id): LockerFolder => ({ id, parent, name, slug: name, level: "public", n: 0 });
const view = (files: LockerFile[], folders: LockerFolder[] = []): LockerView => ({ locker: { bytes: 0 } as LockerView["locker"], files, folders });

test("雲端：每一種檔案分到對的分類", () => {
  assert.equal(tabOf({ kind: "image" }), "photo");
  assert.equal(tabOf({ kind: "youtube", link: null }), "video");
  assert.equal(tabOf({ kind: "facebook", link: "https://fb.example", embed: true }), "video");
  assert.equal(tabOf({ kind: "facebook", link: "https://fb.example" }), "link");
  assert.equal(tabOf({ kind: "audio" }), "audio");
  assert.equal(tabOf({ kind: "pdf" }), "doc");
  assert.equal(ofTab([file(), file({ kind: "ppt" })], "doc").length, 1);
});

test("雲端：排序和新舊對調", () => {
  const list = [file({ id: "a", at: "2026-01-02T00:00:00Z", day: "2025-01-01", name: "第10課" }), file({ id: "b", at: "2026-01-01T00:00:00Z", day: "2025-06-01", name: "第2課" })];
  const ids = (by: "at" | "day" | "name", desc: boolean) => sortFiles(list, { by, desc }).map((f) => f.id).join("");
  assert.equal(ids("at", true), "ab");
  assert.equal(ids("day", true), "ba");
  assert.equal(ids("name", false), "ba", "檔名裡的數字照大小排");
  assert.deepEqual(flipSort({ by: "at", desc: true }, "at"), { by: "at", desc: false });
  assert.deepEqual(flipSort({ by: "at", desc: true }, "name"), { by: "name", desc: false }, "檔名第一次按是順著排");
});

test("雲端：縮圖五段大小，小的照年月分組", () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((s) => zoomOf(s, 390).cols), [1, 2, 3, 5, 8]);
  assert.ok(zoomOf(2, 1100).cols > zoomOf(2, 390).cols);
  const list = [file({ day: "2026-12-03" }), file({ day: "2026-12-01" }), file({ day: "2026-11-30" })];
  const rows = tileRows(list, 5, "month", "day");
  assert.deepEqual(rows.map((r) => ("title" in r ? `${r.title}：${r.n}` : r.files.length)), ["2026 年 12 月：2", 2, "2026 年 11 月：1", 1]);
  assert.equal(tileRows(list, 2, "none", "day").length, 2);
  assert.equal(tileRows(list, 5, "month", "name").length, 1, "照檔名排時不分組");
});

test("雲端：資料夾的路、樹、底下每一層", () => {
  const all = [dir("a", "", "甲"), dir("b", "a", "乙"), dir("c", "b", "丙"), dir("d", "", "丁")];
  assert.deepEqual(wayTo(all, "c").map((f) => f.id), ["a", "b", "c"]);
  assert.deepEqual([...under(all, "a")].sort(), ["a", "b", "c"]);
  assert.deepEqual(treeOf(all).map((x) => x.deep), treeOf(all).map((x) => wayTo(all, x.folder.id).length - 1));
  assert.equal(treeOf(all).length, 4);
  assert.equal(lockerPath({ id: "m1", code: "TW1234567" }, all, "c"), `/TW1234567/LINE/${["甲", "乙", "丙"].map(encodeURIComponent).join("/")}`);
  assert.equal(lockerPath({ id: "m1", code: null }), "/locker/m1");
  assert.equal(sharePath({ id: "x", code: "2026-k7m" }, "TW1234567"), "/TW1234567/2026-k7m");
  assert.equal(sharePath({ id: "x", code: "2026-k7m" }, null), "/f/x");
});

test("雲端：先改畫面，資料夾的數量跟著變", () => {
  const v = putIn(view([], [dir("a"), dir("b", "a")]), [file({ id: "x", folder: "b", bytes: 5 }), file({ id: "y", bytes: 7 })]);
  assert.deepEqual(v.folders.map((d) => d.n), [1, 1]);
  assert.equal(v.locker.bytes, 12);
  assert.equal(putIn(v, [file({ id: "x", folder: "", bytes: 5 })]).files.length, 2, "同一個檔案不會變成兩個");
  assert.deepEqual(change(v, new Set(["y"]), { folder: "a" }).folders.map((d) => d.n), [2, 1]);
  assert.deepEqual(takeOut(v, new Set(["x"])).folders.map((d) => d.n), [0, 0]);
  const gone = dropDir(v, "a");
  assert.equal(gone.folders[0]!.parent, "", "下一層往上搬");
  assert.equal(dropDir(v, "b").files.find((f) => f.id === "x")!.folder, "a", "裡面的檔案往上搬");
});

test("雲端：選單每一項不能按時都說得出原因", () => {
  const base = { edit: false, download: null, member: true, fixed: false, desks: 0 };
  const pic = file();
  assert.match(menuWhy("download", { file: pic, ...base })!, /本人/);
  assert.equal(menuWhy("download", { file: pic, ...base, download: "/x" }), undefined);
  assert.match(menuWhy("download", { file: file({ kind: "web", link: "https://a.example" }), ...base })!, /連結/);
  assert.match(menuWhy("level", { file: pic, ...base, edit: true, fixed: true })!, /固定/);
  assert.match(menuWhy("schedule", { file: file({ kind: "pdf" }), ...base })!, /照片/);
  assert.match(menuWhy("edm", { file: pic, ...base })!, /權限/);
  assert.equal(menuWhy("share", { file: pic, ...base }), undefined);
  assert.match(menuWhy("list", { file: pic, ...base, member: false })!, /登入/);
});

test("雲端：小字和月份", () => {
  assert.equal(lineOf(file({ kind: "pdf", bytes: 2048 }), "day"), "2026/12/01・2 KB");
  assert.equal(lineOf(file({ kind: "web", link: "https://www.example.com/a", bytes: 0 }), "day"), "2026/12/01・example.com");
  assert.deepEqual(monthsAround("2026-12-26", 1, 2), ["2026-11", "2026-12", "2027-01", "2027-02"]);
});
