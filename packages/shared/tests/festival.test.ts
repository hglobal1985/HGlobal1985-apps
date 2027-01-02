import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanFestivals, DEFAULT_FESTIVALS, type Festival, type When } from "../src/festival-set.ts";
import { nextSpan, nthDay, runsOf, spanOf } from "../src/festival-when.ts";
import { isTry, lookMark, lookOld, nextTurn, type Run, runNow, SKIN_LIST, skinFor, tryRun } from "../src/festival.ts";
import { LUNAR_YEARS, lunarDay } from "../src/lunar.ts";

const tw = (t: string) => Date.parse(`${t}+08:00`);
const one = (id: string, when: When, skin: Festival["skin"] = "xmas"): Festival => ({ id, title: id, skin, on: true, when });

test("農曆：春節、元宵、端午、中秋、除夕都對", () => {
  const cny = { 2025: "2025-01-29", 2026: "2026-02-17", 2027: "2027-02-06", 2028: "2028-01-26", 2029: "2029-02-13", 2030: "2030-02-03", 2031: "2031-01-23", 2032: "2032-02-11", 2033: "2033-01-31", 2034: "2034-02-19", 2035: "2035-02-08" };
  for (const [y, day] of Object.entries(cny)) assert.equal(lunarDay(Number(y), 1, 1), day);
  assert.equal(lunarDay(2027, 5, 5), "2027-06-09");
  assert.equal(lunarDay(2027, 8, 15), "2027-09-15");
  assert.equal(lunarDay(2025, 8, 15), "2025-10-06", "閏六月以後的");
  assert.equal(lunarDay(2033, 12, 30), "2034-02-18", "除夕：閏十一月那年");
  for (let y = LUNAR_YEARS[0]; y < LUNAR_YEARS[1]; y++) {
    const eve = lunarDay(y, 12, 30)!;
    assert.equal(Date.parse(lunarDay(y + 1, 1, 1)!) - Date.parse(eve), 86_400_000, `${y} 的除夕隔天就是大年初一`);
  }
  assert.equal(lunarDay(LUNAR_YEARS[1] + 1, 1, 1), null, "表以外的不亂猜");
});
test("第幾個星期幾：母親節（五月第二個星期日）、最後一個星期四", () => {
  assert.equal(nthDay(2026, 5, 2, 0), "2026-05-10");
  assert.equal(nthDay(2027, 5, 2, 0), "2027-05-09");
  assert.equal(nthDay(2026, 11, 5, 4), "2026-11-26");
  assert.equal(nthDay(2026, 7, 5, 5), "2026-07-31");
});
test("預設：每年十二月一整個月是雪夜耶誕，台灣時間半夜換", () => {
  const [run, ...more] = runsOf(DEFAULT_FESTIVALS.list.slice(0, 3), tw("2026-12-27T05:00:00"));
  assert.deepEqual([run!.skin, run!.from, run!.to], ["xmas", tw("2026-12-01T00:00:00"), tw("2027-01-01T00:00:00")]);
  // 緊接著的下兩檔：一月一整個月的煙火跨年、二月一整個月的賀新年，中間沒有空檔。
  assert.deepEqual(more.map((x) => [x.skin, x.from, x.to]), [["nye", tw("2027-01-01T00:00:00"), tw("2027-02-01T00:00:00")], ["cny", tw("2027-02-01T00:00:00"), tw("2027-03-01T00:00:00")]]);
  assert.equal(skinFor([run!, ...more], [], tw("2027-01-01T00:00:00")), "nye");
  assert.equal(skinFor([run!, ...more], [], tw("2027-02-01T00:00:00")), "cny");
  assert.equal(skinFor([run!, ...more], [], tw("2027-03-01T00:00:00")), "classic");
  assert.equal(runsOf(DEFAULT_FESTIVALS.list, tw("2028-02-10T00:00:00"))[0]!.to, tw("2028-03-01T00:00:00"), "閏年多一天");
  assert.equal(skinFor([run!], [], tw("2026-12-31T23:59:59")), "xmas");
  assert.equal(skinFor([run!], [], tw("2027-01-01T00:00:00")), "classic");
  assert.equal(skinFor([run!], [run!.key], tw("2026-12-27T05:00:00")), "classic", "自己切回去的");
  const later = runsOf(DEFAULT_FESTIVALS.list.slice(0, 3), tw("2027-11-20T00:00:00"));
  assert.deepEqual(later.map((x) => x.skin), ["xmas", "nye", "cny"]);
  assert.notEqual(later[0]!.key, run!.key, "明年是新的一檔，切回去的也會再換");
  assert.equal(nextTurn(later, tw("2027-11-20T00:00:00")), tw("2027-12-01T00:00:00"));
  assert.deepEqual(runsOf(DEFAULT_FESTIVALS.list.slice(0, 3), tw("2027-06-01T00:00:00")), []);
});
test("整年十二款：一個月一款，每一天都剛好有一款，中間沒有空檔", () => {
  const YEAR = ["nye", "cny", "sakura", "kids", "carnation", "dragonboat", "ocean", "camping", "moon", "national", "maple", "xmas"];
  for (const y of [2027, 2028]) for (let at = tw(`${y}-01-01T12:00:00`); at < tw(`${y + 1}-01-01T00:00:00`); at += 86_400_000) {
    const month = new Date(at + 8 * 3_600_000).getUTCMonth();
    assert.equal(skinFor(runsOf(DEFAULT_FESTIVALS.list, at), [], at), YEAR[month], new Date(at).toISOString());
  }
});
test("跨年、農曆前後幾天、只有一次、2 月 29 日", () => {
  assert.deepEqual(spanOf({ how: "solar", from: "12-20", to: "01-05" }, 2026), ["2026-12-20", "2027-01-05"]);
  assert.equal(runsOf([one("a", { how: "solar", from: "12-20", to: "01-05" })], tw("2027-01-03T00:00:00")).length, 1, "過了年還在同一檔");
  assert.deepEqual(spanOf({ how: "lunar", month: 1, day: 1, before: 7, after: 15 }, 2027), ["2027-01-30", "2027-02-21"]);
  assert.deepEqual(spanOf({ how: "solar", from: "02-29", to: "02-29" }, 2027), ["2027-02-28", "2027-02-28"]);
  assert.equal(spanOf({ how: "once", from: "2027-01-01", to: "2027-01-03" }, 2028), null);
  assert.deepEqual(nextSpan({ how: "once", from: "2025-01-01", to: "2025-01-03" }, tw("2026-01-01T00:00:00")), null);
  assert.deepEqual(nextSpan({ how: "solar", from: "12-01", to: "12-31" }, tw("2026-12-31T23:00:00")), ["2026-12-01", "2026-12-31"]);
  assert.deepEqual(nextSpan({ how: "solar", from: "12-01", to: "12-31" }, tw("2027-01-01T00:00:00")), ["2027-12-01", "2027-12-31"]);
});
test("重疊時後開始的優先，結束後回到還沒結束的那一檔", () => {
  const list = [one("year", { how: "solar", from: "12-01", to: "01-31" }), one("day", { how: "solar", from: "12-24", to: "12-25" }, "classic")];
  const runs = runsOf(list, tw("2026-12-10T00:00:00"));
  assert.equal(runNow(runs, tw("2026-12-20T00:00:00"))!.title, "year");
  assert.equal(runNow(runs, tw("2026-12-24T00:00:00"))!.title, "day");
  assert.equal(runNow(runs, tw("2026-12-26T00:00:00"))!.title, "year");
  assert.equal(runsOf([{ ...list[0]!, on: false }], tw("2026-12-10T00:00:00")).length, 0, "關掉的不算");
});
test("期間裡換了款：變成新的一檔，全部再換一次；只改結束的那天不算", () => {
  const at = tw("2026-12-10T00:00:00");
  const key = (f: Festival) => runsOf([f], at)[0]!.key;
  const a = one("a", { how: "solar", from: "12-01", to: "12-31" });
  assert.notEqual(key(a), key({ ...a, skin: "classic" }));
  assert.equal(key(a), key({ ...a, when: { how: "solar", from: "12-01", to: "12-28" } }));
});
test("佈景記號：檔案、款式、檔期有一樣換了，舊畫面就要強制換新；自己會換的、不知道的不動", () => {
  const xmas: Run = { key: "xmas|2026-12-01|xmas", skin: "xmas", title: "耶誕節", from: 100, to: 200 };
  const [plain, fest] = [lookMark("aaa", null), lookMark("aaa", xmas)];
  assert.deepEqual([plain, fest, lookMark("", xmas)], ["aaa/classic/", "aaa/xmas/xmas%7C2026-12-01%7Cxmas", ""]);
  assert.equal(lookOld(plain, plain, [], 150), false);
  assert.equal(lookOld(plain, fest, [], 150), true, "後台剛打開的檔期，這一頁不知道");
  assert.equal(lookOld(plain, fest, [xmas], 150), false, "日子到了，這一頁自己就換過去了");
  assert.equal(lookOld(fest, plain, [xmas], 250), false, "過完節自己換回來了");
  assert.equal(lookOld(fest, plain, [xmas], 150), true, "後台提早關掉");
  assert.equal(lookOld(fest, lookMark("bbb", xmas), [xmas], 150), true, "同一款，檔案改了一版");
  assert.equal(lookOld(fest, lookMark("aaa", { ...xmas, key: "xmas|2026-12-01|snow" }), [xmas], 150), true);
  assert.deepEqual([lookOld("", fest, [], 150), lookOld(plain, "", [], 150)], [false, false], "不知道就當作沒有變");
});

const ALL = DEFAULT_FESTIVALS.list.map((x) => x.id);
test("設定整理：沒設定過給預設；清空就是真的沒有；壞的日期、不認識的佈景丟掉", () => {
  assert.deepEqual(cleanFestivals(null), DEFAULT_FESTIVALS);
  assert.deepEqual(cleanFestivals({ list: [] }).list, []);
  const v = cleanFestivals({ known: ALL, list: [{ id: "a", title: "  春節 ", skin: "xmas", when: { how: "lunar", month: 13, day: 0, before: 99, after: 3 } }, { id: "a", skin: "xmas", when: { how: "solar" } }, { id: "b", skin: "nope", when: { how: "solar" } }, { id: "c", skin: "xmas", when: { how: "once", from: "2027-02-30", to: "2027-03-01" } }, { id: "d", skin: "xmas", when: { how: "once", from: "2027-03-05", to: "2027-03-01" } }] });
  assert.deepEqual(v.list.map((x) => [x.id, x.title, x.when]), [["a", "春節", { how: "lunar", month: 12, day: 1, before: 40, after: 3 }], ["d", "雪夜耶誕", { how: "once", from: "2027-03-01", to: "2027-03-05" }]]);
  assert.deepEqual(cleanFestivals(v), v);
  assert.equal(new Set(SKIN_LIST.map((x) => x.id)).size, SKIN_LIST.length);
});
test("存過的檔期：之後新做好的月份自己加進來；自己拿掉的、已經另外排的不會多一份", () => {
  const [xmas, nye, cny] = DEFAULT_FESTIVALS.list as [Festival, Festival, Festival];
  const ids = (v: unknown) => cleanFestivals(v).list.map((x) => x.id);
  assert.deepEqual(ids({ list: [{ ...xmas, on: false }, nye] }), ALL, "以前存的，還不知道有二月以後的");
  assert.equal(cleanFestivals({ list: [{ ...xmas, on: false }, nye] }).list[0]!.on, false, "他關掉的照樣關著");
  assert.deepEqual(ids({ list: [xmas], known: ALL }), ["xmas"], "看過以後自己拿掉的");
  assert.deepEqual(ids({ known: ALL.filter((x) => x !== "cny"), list: [{ ...cny, id: "mine" }] }), ["mine"], "自己另外排了同一款");
  const once = cleanFestivals({ list: [xmas] });
  assert.deepEqual(cleanFestivals(JSON.parse(JSON.stringify(once))), once, "再存一次不變");
});
test("試用：一定穿那一款，經典校園也試得到；同一款每次算出來都一樣", () => {
  const now = tw("2027-01-05T12:00:00");
  const real = runsOf(DEFAULT_FESTIVALS.list, now);
  assert.equal(skinFor([tryRun("cny")], real.map((r) => r.key), now), "cny");
  assert.equal(skinFor([tryRun("classic")], [], now), "classic");
  assert.deepEqual(tryRun("cny"), tryRun("cny"));
  assert.ok(isTry(tryRun("cny")) && !real.some(isTry) && !isTry(null));
});
