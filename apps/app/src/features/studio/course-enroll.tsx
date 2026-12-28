/** 報名：費用、早鳥、繳費說明、要不要報名、邀請碼，和「這一堂的幫手」。要不要報名的規則在 packages/shared/src/gate.ts 的 mustEnroll。 */
import { View } from "react-native";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { DateSelect, Field, SegmentTabs, SheetRow, SwitchRow } from "@kit/ui";
import { LIMITS } from "@shared/studio.ts";
import { useField } from "./course-form.tsx";
import { useDesk, useDoc } from "./desk.ts";
import { Helpers } from "./helpers.tsx";
import { Hint } from "./parts.tsx";

const digits = (v: string, max = 10_000_000): number => Math.min(max, Number(v.replace(/\D/g, "")) || 0);
export function Enroll() {
  const desk = useDesk();
  const { sp } = useTheme();
  const x = useDoc((d) => d.course);
  const { enrolled, can } = desk.course.use();
  const [price, early, pay, code] = [useField("price"), useField("early"), useField("payNote"), useField("inviteCode")];
  // 網站上現在還是免費的、已經上架的。
  const was = desk.steps.use((s) => (s.base.course.price > 0 || s.base.course.priceTba || desk.fresh ? "" : s.base.course.status));
  const why = price.why;
  const how = x.priceTba ? "tba" : x.price > 0 ? "pay" : "free";
  // 切到「要繳費」還沒打金額時，也要停在「要繳費」。
  const pick = (k: "free" | "pay" | "tba") => {
    if (why) return;
    if (k === "tba") desk.set((d) => ({ ...d, course: { ...d.course, priceTba: true, price: 0, early: null } }));
    else desk.set((d) => ({ ...d, course: { ...d.course, priceTba: false, price: k === "free" ? 0 : d.course.price || 100, early: k === "free" ? null : d.course.early } }));
  };
  return (
    <>
      <SegmentTabs options={[{ key: "free", label: "免費" }, { key: "pay", label: "要繳費" }, { key: "tba", label: "還沒公布" }]} value={how} onChange={pick} />
      {why ? <Hint>{why}</Hint> : null}
      {enrolled ? <Hint>已經有 {enrolled} 個人報名：改費用只影響之後才報名的人。</Hint> : null}
      {how === "pay" ? (
        <>
          <Field label="費用（元）" kind="number" value={String(x.price)} onChange={(v) => desk.field("price", digits(v))} error={price.error} disabled={!!why} />
          <View style={{ gap: sp(10) }}>
            <SwitchRow label="早鳥價" sub="在這一天以前報名比較便宜" value={!!x.early} onChange={(on) => desk.field("early", on ? { price: Math.max(1, Math.round(x.price * 0.9)), until: x.starts ?? "" } : null)} disabled={!!why} />
            {x.early ? (
              <View style={{ flexDirection: "row", gap: sp(10) }}>
                <View style={{ flex: 1 }}>
                  <Field label="早鳥價（元）" kind="number" value={String(x.early.price || "")} onChange={(v) => desk.field("early", { price: digits(v), until: x.early!.until })} error={early.error} disabled={!!why} />
                </View>
                <View style={{ flex: 1.3 }}>
                  <DateSelect label="到哪一天為止" value={x.early.until || null} onChange={(until) => desk.field("early", { price: x.early!.price, until: until ?? "" })} disabled={!!why} />
                </View>
              </View>
            ) : null}
          </View>
          <SwitchRow label="鑽石以上免費" value={x.diamondFree} onChange={(v) => desk.field("diamondFree", v)} disabled={!!why} />
          <Field label="繳費說明" multiline rows={4} value={x.payNote} onChange={(v) => desk.field("payNote", v)} max={LIMITS.payNote} error={pay.error} disabled={!!pay.why} placeholder="例如：現場繳給櫃台，或匯款到哪個帳戶" />
        </>
      ) : null}
      {was === "published" && how !== "free" ? <Hint>現在已經能看的會員，之後一樣能看，不用報名；今天以後才加入的會員要報名。</Hint> : null}
      {x.kind === "list" ? null : (
        <View style={{ gap: sp(10) }}>
          {how === "free" && !x.inviteOnly && !x.codeOn ? <SwitchRow label="一定要報名" sub="例如要先知道有幾個人來；報名當下就能看，不用審核" value={x.enrollOn} onChange={(v) => desk.field("enrollOn", v)} disabled={!!code.why} /> : null}
          <SwitchRow label="開放邀請碼" sub="報名時多一格可以輸入邀請碼，輸入對了就直接開通，不用審核" value={x.codeOn} onChange={(v) => desk.field("codeOn", v)} disabled={!!code.why} />
          {x.codeOn ? <Field label="邀請碼" value={x.inviteCode} onChange={(v) => desk.field("inviteCode", v.trim())} max={LIMITS.inviteCode} error={code.error} hint="沒有邀請碼的人也可以報名，要等審核" disabled={!!code.why} /> : null}
        </View>
      )}
      {how === "free" ? <Hint>{x.inviteOnly || x.codeOn ? "沒有邀請碼的人報名，要等審核的人同意。" : x.enrollOn ? "符合身分和獎銜的人，報名當下就能看。" : "免費課程不用報名，符合身分和獎銜就能直接看。"}</Hint> : how === "tba" ? <Hint>網站上會寫「費用還沒公布」，先不開放報名。</Hint> : <Hint>報名後由審核的人確認繳費，通過才能看。</Hint>}
      {can.manage && !desk.fresh ? (
        <>
          <SheetRow icon="ph-users-three-fill" title="名單" subtitle="報名或訂閱的人、匯出試算表" onPress={() => go(`/course/${desk.id}/roster`)} />
          <Helpers id={desk.id} />
        </>
      ) : null}
    </>
  );
}
