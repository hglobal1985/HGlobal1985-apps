import { test } from "node:test";
import assert from "node:assert/strict";
import { exifTakenDate } from "../src/core/exif-date.ts";

// 自己組一段最小的 EXIF（小端序）：IFD0 指到 Exif 子目錄，子目錄裡有 DateTimeOriginal。
function sample(date: string): ArrayBuffer {
  const tiff: number[] = [0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0];
  const le16 = (n: number) => [n & 0xff, n >> 8];
  const le32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24];
  tiff.push(...le16(1), ...le16(0x8769), ...le16(4), ...le32(1), ...le32(26), ...le32(0));
  tiff.push(...le16(1), ...le16(0x9003), ...le16(2), ...le32(20), ...le32(44), ...le32(0));
  tiff.push(...[...date].map((c) => c.charCodeAt(0)), 0);
  const head = [0xff, 0xd8, 0xff, 0xe1, 0, 0, 0x45, 0x78, 0x69, 0x66, 0, 0];
  return new Uint8Array([...head, ...tiff]).buffer;
}

test("照片拍攝日期：讀得出 EXIF 的 DateTimeOriginal（杜杜龍 2026-12-16 縮圖日期第二順位）", () => {
  assert.equal(exifTakenDate(sample("2025:03:14 10:20:30")), "2025-03-14");
});
test("照片拍攝日期：沒有 EXIF 或格式不對回 null", () => {
  assert.equal(exifTakenDate(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer), null);
  assert.equal(exifTakenDate(sample("0000:00:00 00:00:00")), null);
});
