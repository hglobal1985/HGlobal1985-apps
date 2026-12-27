/** 後台「批次修改」的純計算：哪些欄位、打開的才改、少選什麼、一段一段送、中途斷掉接著做。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type FormField, type FormView, IDENTITY_LABEL } from "@shared/id-api.ts";
import { BULK, type BulkDone, type BulkPlan } from "@shared/bulk.ts";
import { bulkFields, doneSay, type Draft, headSay, lackOf, namesSay, nameOf, offWhy, sendAll, setOf } from "../src/features/admin/members/bulk/plan.ts";

const field = (key: string, label: string, v: Partial<FormField> = {}): FormField => ({ key, label, type: "text", group: "amway", required: false, who: null, help: null, options: null, ...v }) as FormField;
const FORM = {
  identities: [{ value: "business", label: IDENTITY_LABEL.business }, { value: "consumer", label: IDENTITY_LABEL.consumer }, { value: "non_amway", label: IDENTITY_LABEL.non_amway }],
  answers: { none: "無", unknown: "不知道" },
  systems: [{ id: "s1", name: "寰宇", ours: true }, { id: "s2", name: "別的", ours: false }],
  fields: [
    field("education_system", "體系"), field("education_center", "教育中心"), field("rank", "我的獎銜", { who: ["business"] }), field("phone", "電話", { group: "contact" }),
    field("upline_diamond", "上手鑽石"), field("upline_platinum", "上手白金"), field("job_title", "傳統職業", { group: "basic" }), field("team", "組別", { group: "custom" }), field("diary", "心得", { group: "custom", type: "textarea" }),
  ],
} as unknown as FormView;
const yes = () => true;

test("批次修改：常一起改的排前面，私密的、每個人不同的不列；職務只看得到他能改的", () => {
  const all = bulkFields(FORM, yes);
  assert.deepEqual(all.main.map((f) => f.key), ["education_system", "education_center", "rank", "upline_platinum", "upline_diamond"]);
  assert.deepEqual(all.more.map((f) => f.key), ["job_title", "team"], "電話、長文不在裡面");
  const some = bulkFields(FORM, (keys) => keys.every((k) => k === "education_center"));
  assert.deepEqual([some.main.map((f) => f.key), some.more], [["education_center"], []]);
  assert.equal(nameOf(FORM.fields[2]!), "獎銜", "別人的獎銜不寫「我的」");
});
test("批次修改：打開的才送；清空送空的；現在不能改的不送", () => {
  const d: Draft = { identity: { mode: "set", value: "consumer" }, rank: { mode: "set", value: "Diamond" }, education_center: { mode: "set", value: "甲中心" }, upline_platinum: { mode: "clear", value: null } };
  assert.deepEqual(setOf(d, FORM), { identity: "consumer", fields: { education_center: "甲中心", upline_platinum: null } }, "換成的身分沒有獎銜，就不送獎銜");
  assert.equal(offWhy(FORM.fields[2]!, d, FORM), `${IDENTITY_LABEL.consumer}沒有這一欄`);
  assert.equal(offWhy(FORM.fields[1]!, { education_system: { mode: "set", value: { text: "別的", id: "s2" } } }, FORM), "選的系統沒有寰宇的中心，會變成「無」");
  assert.deepEqual(setOf({}, FORM), { fields: {} });
});
test("批次修改：還不能發布的原因", () => {
  assert.equal(lackOf({}, FORM), "先打開要改的欄位");
  assert.equal(lackOf({ identity: { mode: "set", value: null } }, FORM), "身分還沒選");
  assert.equal(lackOf({ rank: { mode: "set", value: null } }, FORM), "獎銜還沒選");
  assert.equal(lackOf({ upline_platinum: { mode: "clear", value: null } }, FORM), null, "清空不用選");
  assert.equal(lackOf({ rank: { mode: "set", value: "Diamond" } }, FORM), null);
});
test("批次修改：標題、名字、做完那一句", () => {
  const plan = (total: number, ids: string[]) => ({ total, ids }) as unknown as BulkPlan;
  assert.equal(headSay(3, null), "選了 3 位");
  assert.equal(headSay(3, plan(3, ["a", "b"])), "選了 3 位，會改 2 位、1 位不改");
  assert.equal(headSay(3, plan(3, ["a", "b", "c"])), "選了 3 位，會改 3 位");
  assert.equal(headSay(3, plan(3, [])), "選了 3 位，沒有人會改到");
  const five = { n: 5, people: ["甲", "乙", "丙", "丁", "戊"].map((name) => ({ id: name, name })) };
  assert.equal(namesSay(five), "甲、乙、丙等 5 位");
  assert.equal(namesSay(five, 5), "甲、乙、丙、丁、戊");
  assert.equal(doneSay(5, 0), "已改好 5 位");
  assert.equal(doneSay(5, 2), "已改好 5 位，2 位剛剛有變動，沒有改到");
  assert.equal(doneSay(40, 0, false), "做到一半停了，已改好 40 位");
});

const ids = Array.from({ length: 100 }, (_, i) => `m${i}`);
const ok = (part: string[]): BulkDone => ({ batch: "b", done: part, skip: [], members: part });
const rest = async () => undefined;
test("批次修改：一段一段送，沒回答的再送一次；還是不行就停，接著做從還沒改的開始", async () => {
  const sizes: number[] = [];
  const ticks: number[] = [];
  let lost = 1;
  const whole = await sendAll(ids, async (part) => {
    sizes.push(part.length);
    if (sizes.length === 2 && lost--) throw new Error("斷線");
    return ok(part);
  }, { again: yes, rest, tick: (n) => ticks.push(n) });
  assert.deepEqual([sizes, ticks], [[BULK.at, BULK.at, BULK.at, 20], [40, 80, 100]]);
  assert.deepEqual([whole.done.length, whole.left.length, whole.stop], [100, 0, null]);

  let n = 0;
  const half = await sendAll(ids, async (part) => {
    if (++n > 1) throw new Error("一直斷線");
    return ok(part);
  }, { again: yes, rest, tick: () => undefined });
  assert.deepEqual([half.done.length, half.left.length, half.left[0], (half.stop as Error).message, n], [40, 60, "m40", "一直斷線", 3], "每一段最多送兩次");
  const later = await sendAll(half.left, async (part) => ok(part.slice(1)), { again: yes, rest, tick: () => undefined });
  assert.deepEqual([later.done.length, later.skip, later.left], [58, 2, []], "沒改到的照實算");
});
test("批次修改：再送也一樣的錯不重送；面板關掉，這一段送完就停", async () => {
  let n = 0;
  const no = await sendAll(ids, async () => {
    n++;
    throw new Error("沒有權限");
  }, { again: () => false, rest, tick: () => undefined });
  assert.deepEqual([n, no.done.length, no.left.length], [1, 0, 100]);
  let shut = false;
  const quit = await sendAll(ids, async (part) => {
    shut = true;
    return ok(part);
  }, { again: yes, rest, tick: () => undefined, quit: () => shut });
  assert.deepEqual([quit.done.length, quit.left.length, quit.stop], [40, 60, null]);
});
