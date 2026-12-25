/** 用說的：停多久算說完、瀏覽器自己斷線要接著聽、停頓以後的字不能不見、不能用的裝置不要一直試。 */
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { type Heard, listen, type ListenOptions, type Recognizer } from "../src/voice/listen.ts";

/** 假的瀏覽器語音辨識。 */
function mic(o: Omit<ListenOptions, "onText" | "onEnd"> = {}, start?: () => void) {
  const all: Rec[] = [];
  class Rec implements Recognizer {
    lang = "";
    interimResults = false;
    continuous = false;
    onresult: Recognizer["onresult"] = null;
    onend: Recognizer["onend"] = null;
    onerror: Recognizer["onerror"] = null;
    constructor() {
      all.push(this);
    }
    start() {
      start?.();
    }
    stop() {
      this.onend?.();
    }
    abort() {}
  }
  const got = { text: "", end: [] as [string, string | null][] };
  const run = listen(Rec, { ...o, onText: (t) => (got.text = t), onEnd: (t, f) => got.end.push([t, f]) });
  const say = (parts: [string, boolean][], from = 0) => all.at(-1)!.onresult!({ resultIndex: from, results: parts.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal })) } as Heard);
  return { got, run, say, all, last: () => all.at(-1)! };
}
test("用說的", async (t) => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  t.after(() => mock.timers.reset());
  await t.test("邊說邊出字；停 4 秒算說完，句尾的標點拿掉", () => {
    const m = mic();
    assert.equal(m.last().lang, "zh-TW");
    m.say([["公益", false]]);
    m.say([["公益多一點。", true]]);
    assert.equal(m.got.text, "公益多一點");
    mock.timers.tick(3900);
    assert.equal(m.got.end.length, 0);
    m.say([["公益多一點", true], ["培訓少一點", true]], 1);
    mock.timers.tick(4000);
    assert.deepEqual(m.got.end, [["公益多一點。培訓少一點", null]]);
  });
  await t.test("搜尋：一句話定稿後 0.8 秒就送出", () => {
    const m = mic({ quick: true });
    m.say([["吳政儒", true]]);
    mock.timers.tick(800);
    assert.deepEqual(m.got.end, [["吳政儒", null]]);
  });
  await t.test("一直沒開口：12 秒後結束", () => {
    const m = mic();
    mock.timers.tick(12_000);
    assert.deepEqual(m.got.end, [["", "silent"]]);
  });
  await t.test("瀏覽器中途自己斷線：接著聽，前面的字留著", () => {
    const m = mic();
    m.say([["培訓", false]]);
    mock.timers.tick(2000);
    m.last().onend!();
    assert.equal(m.all.length, 2);
    m.say([["十支", true]]);
    assert.equal(m.got.text, "培訓十支");
    m.run.stop();
    assert.deepEqual(m.got.end, [["培訓十支", null]]);
  });
  await t.test("一開就斷兩次＝這台不能用；不准用麥克風說得出原因；取消了什麼都不送", () => {
    const bad = mic();
    bad.last().onend!();
    bad.last().onend!();
    assert.deepEqual([bad.all.length, bad.got.end], [2, [["", "broken"]]]);
    const no = mic();
    no.last().onerror!({ error: "not-allowed" });
    no.last().onend!();
    assert.deepEqual(no.got.end, [["", "denied"]]);
    const off = mic();
    off.say([["不要", true]]);
    off.run.cancel();
    mock.timers.tick(20_000);
    assert.deepEqual(off.got.end, []);
    assert.throws(() => mic({}, () => { throw new Error("已經在聽了"); }));
  });
  await t.test("停下來卻沒有通知的瀏覽器：1.2 秒後照樣送出", () => {
    const m = mic();
    m.last().stop = () => undefined;
    m.say([["公益", true]]);
    m.run.stop();
    mock.timers.tick(1200);
    assert.deepEqual(m.got.end, [["公益", null]]);
  });
});
