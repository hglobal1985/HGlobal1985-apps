// 切換身份不清掉資料（杜杜龍 2026-12-14 永久）：欄位較少的身份按儲存時，被隱藏的欄位絕對不送出，會員中心裡的值就保留，切回來會自動復原。
import { test } from "node:test";
import assert from "node:assert/strict";
import { sendableKey, type ProfileKey } from "../src/features/profile/identity-keys.ts";

const ALL: ProfileKey[] = ["job_title", "legal_name", "display_name", "contact_email", "member_number", "education_system", "education_center", "rank", "upline_platinum", "upline_diamond", "after_meeting_group", "join_date", "app_referral", "app_referral_detail"];
const sent = (o: { amway: boolean; newcomer: boolean; refOpen: boolean }) => ALL.filter((k) => sendableKey(k, o));

test("安麗會員消費者：獎銜、會後會、會員編號、系統、中心不送（保留原值）", () => {
  const s = sent({ amway: true, newcomer: true, refOpen: true });
  for (const k of ["rank", "after_meeting_group", "member_number", "education_system", "education_center"] as ProfileKey[]) assert.ok(!s.includes(k), k);
  for (const k of ["job_title", "contact_email", "join_date", "upline_platinum", "upline_diamond", "app_referral"] as ProfileKey[]) assert.ok(s.includes(k), k);
});

test("非安麗會員：所有安麗欄位都不送（保留原值）", () => {
  const s = sent({ amway: false, newcomer: false, refOpen: false });
  assert.deepEqual(s.sort(), ["contact_email", "display_name", "job_title", "legal_name"]);
});

test("安麗事業經營者：全部欄位都可以送", () => {
  assert.equal(sent({ amway: true, newcomer: false, refOpen: true }).length, ALL.length);
});
