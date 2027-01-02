/** 放微信影片的 NAS 停電、斷網：前台安靜換到播得出來的，一個字的錯誤都不可以出現（杜杜龍 2027-01-02）。 */
import { check, wait } from "./phone.mjs";

/** 從現在開始，畫面上出現過的每一句提示。 */
const watch = (p) => p.evaluate(() => {
  const said = (window.__said = new Set());
  setInterval(() => [".ms", ".em"].forEach((s) => said.add(document.querySelector(s)?.textContent ?? "")), 30);
});
const said = (p) => p.evaluate(() => [...window.__said].filter((x) => x && !/聲音/.test(x)));
const film = () => window.__stage.state().reel?.target.kind === "file";
const real = () => window.__stage.state().playing && window.__stage.state().reel?.target.kind !== "file";

export async function nasChecks() {
  for (const [how, what, ms] of [["dead", "馬上失敗", 4000], ["hang", "一直沒有回應", 7000]])
    await check(`NAS 斷線（${what}）：不用滑就自己換到播得出來的，沒有任何錯誤的字`, async (ok, go) => {
      const p = await go(`/?nas=${how}`);
      await watch(p);
      ok(await p.until(real, ms), `沒有自己換：${JSON.stringify(await p.st())}`);
      await wait(400);
      const words = await said(p);
      ok(!words.length, `出現了字：${words.join("／")}`);
      return p;
    });
  await check("NAS 斷線：整批都是微信影片也接得到下一批；往回滑碰到播不出來的會自己離開", async (ok, go) => {
    const p = await go("/?nas=hang&only=m");
    await watch(p);
    ok(await p.until(real, 9000), `沒有接到下一批：${JSON.stringify(await p.st())}`);
    await wait(400);
    await p.swipe();
    await wait(500);
    ok(await p.until(real, 4000), "再滑一支也要播得出來");
    await p.swipe({ from: 300, to: 700 });
    await wait(500);
    await p.swipe({ from: 300, to: 700 });
    await wait(400);
    ok(await p.until(real, 4000), `往回滑以後卡在播不出來的那一支：${JSON.stringify(await p.st())}`);
    ok(!(await p.evaluate(film)), "還停在微信影片");
    const words = await said(p);
    ok(!words.length, `出現了字：${words.join("／")}`);
    return p;
  });
}
