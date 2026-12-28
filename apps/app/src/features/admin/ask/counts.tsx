/** 問 AI › 次數：每一級獎銜一天可以問幾次、單獨給某一位，和什麼時候扣、什麼時候不扣。 */
import { FormBlock, SkeletonRows, Stepper, SwitchRow } from "@kit/ui";
import { GIFT_AT, clockText } from "@shared/ask-rules.ts";
import { UsesPage } from "../ai-uses/uses-page.tsx";
import { useRules } from "./part.tsx";

export default function AskCounts() {
  return (
    <UsesPage code="ask" title="次數" up="/admin/ask" keys={["askPerson", "askCourse"]}>
      <HowCount />
    </UsesPage>
  );
}
function HowCount() {
  const { v, change, busy } = useRules();
  if (!v) return <SkeletonRows />;
  const off = v.reuse ? undefined : "先到「回答方式」打開「相同問題用存好的答案」";
  return (
    <>
    <FormBlock title="每天幾點恢復次數" hint="台灣時間；重點卡、轉逐字稿的次數也是這個時間">
      <Stepper label="恢復時間" value={v.hour} min={0} max={23} say={clockText} onChange={(hour) => void change({ hour })} />
    </FormBlock>
    <FormBlock title="什麼時候扣次數" hint="按了馬上生效">
      <SwitchRow label="拿存好的答案也扣次數" value={v.chargeHit} disabled={busy} why={off} onChange={(chargeHit) => void change({ chargeHit })} />
      <SwitchRow label="講師有新內容、重新回答要扣" value={v.chargeNew} disabled={busy} why={off} onChange={(chargeNew) => void change({ chargeNew })} />
      <SwitchRow label="次數用完，還可以拿存好的答案" sub="已經有存好答案的問題照樣拿得到，新的問題等恢復時間" value={v.spentOk && !v.chargeHit} disabled={busy} why={off ?? (v.chargeHit ? "拿存好的也扣次數，用完就不能拿" : undefined)} onChange={(spentOk) => void change({ spentOk })} />
      <SwitchRow label="好問題獎勵" sub={`他問的問題被別人用滿 ${GIFT_AT} 次，多送他 1 次，當天的用完才用`} value={v.gift} disabled={busy} why={off} onChange={(gift) => void change({ gift })} />
    </FormBlock>
    </>
  );
}
