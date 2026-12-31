/** 照一張卡的設定，套用到系列裡的其他卡：挑哪一張、勾哪些設定 → 先看每一張會改什麼 → 套用。之後新增的卡也會自動帶好這些設定。 */
import { useState } from "react";
import { View } from "react-native";
import { api, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Check, flashFail, flashText, FormBlock, Select, SkeletonRows, Text, undoBar, useSheetDismiss } from "@kit/ui";
import { downloadPicks, lookPicks } from "@shared/gate-download.ts";
import { APPLY_GROUPS, type ApplyPlan, type SeriesEdit } from "@shared/studio-api.ts";
import { COURSE_LABEL, type CourseFields, sayValue, type StudioCourse } from "@shared/studio.ts";
import { useOptions } from "../../studio/parts.tsx";

/** 伺服器一次最多改這麼多張。 */
const MAX = 60;
type Props = { data: SeriesEdit; path: string; onClose: () => void };
export default function ApplySheet({ data, path, onClose }: Props) {
  const [plan, setPlan] = useState<ApplyPlan | null>(null);
  const live = data.courses.filter((x) => x.status !== "archived");
  const [src, setSrc] = useState(live[0]?.id ?? "");
  const [keys, setKeys] = useState<readonly string[]>([]);
  const { data: card } = useApi<StudioCourse>(src ? `/studio/courses/${src}` : null, { fresh: 30 });
  const fields = card && Object.fromEntries(keys.map((k) => [k, card.doc.course[k as keyof CourseFields]]));
  const send = (ids: string[], dry: boolean) => api<ApplyPlan>("POST", `${path}/apply`, { fields, courses: ids, dry });
  /** 先看會改哪些：卡很多就分幾次問，全部都列出來。 */
  const look = async (ids: string[]): Promise<ApplyPlan> => {
    const first = await send(ids.slice(0, MAX), true);
    return ids.length > MAX ? { ...first, courses: [...first.courses, ...(await look(ids.slice(MAX))).courses] } : first;
  };
  return (
    <BottomSheet tall title={plan ? "會改這些卡" : "照一張卡的設定套用"} subtitle={plan ? "不想改的，把勾拿掉" : data.doc.shown || data.doc.name} closeLabel={false} onClose={onClose}>
      {plan ? (
        <Plan plan={plan} back={() => setPlan(null)} send={(ids) => send(ids, false)} path={path} />
      ) : (
        <Choose
          src={src}
          onSrc={setSrc}
          cards={live}
          card={card?.doc.course}
          keys={keys}
          onKeys={setKeys}
          next={async () => setPlan(await look(data.courses.filter((x) => x.id !== src).map((x) => x.id)))}
        />
      )}
    </BottomSheet>
  );
}
type ChooseProps = { src: string; onSrc: (id: string) => void; cards: SeriesEdit["courses"]; card: CourseFields | undefined; keys: readonly string[]; onKeys: (k: string[]) => void; next: () => Promise<void> };
function Choose({ src, onSrc, cards, card, keys, onKeys, next }: ChooseProps) {
  const [busy, setBusy] = useState(false);
  const say = useSay();
  const flip = (list: readonly string[], on: boolean) => onKeys(on ? [...new Set([...keys, ...list])] : keys.filter((k) => !list.includes(k)));
  const go = async () => {
    setBusy(true);
    await next().catch(flashFail);
    setBusy(false);
  };
  return (
    <>
      <Select label="照哪一張" value={src || null} options={cards.map((x) => ({ key: x.id, label: x.title }))} onChange={onSrc} />
      {card ? (
        APPLY_GROUPS.map((g) => (
          <FormBlock key={g.key} title={g.label}>
            {g.fields.length > 1 ? <Check label="這一塊全部" value={g.fields.every((f) => keys.includes(f))} onChange={(on) => flip(g.fields, on)} /> : null}
            {g.fields.map((f) => (
              <Check key={f} label={`${COURSE_LABEL[f]}：${say(f, card[f])}`} value={keys.includes(f)} onChange={(on) => flip([f], on)} />
            ))}
          </FormBlock>
        ))
      ) : (
        <SkeletonRows />
      )}
      <Button fullWidth loading={busy} disabled={!card || !keys.length} label={keys.length ? "先看會改哪些卡" : "先勾要套用的設定"} onPress={() => void go()} />
    </>
  );
}
/** 品牌、獎銜存的是代號，寫成名字。 */
function useSay(): (f: keyof CourseFields, v: unknown) => string {
  const o = useOptions();
  return (f, v) => {
    if (f === "brands") return (v as string[]).map((id) => o?.brands.find((b) => b.id === id)?.name ?? "").filter(Boolean).join("、") || "（空白）";
    if (f === "minRank") return v ? (o?.ranks.find((r) => r.code === v)?.name ?? "有限制") : "不限";
    if (f === "look") return lookPicks(o?.ranks ?? []).find((x) => x.key === (v || "guest"))?.label ?? "指定獎銜以上";
    if (f === "download") return v ? (downloadPicks(o?.ranks ?? []).find((x) => x.key === v)?.label ?? "指定獎銜以上") : `照全站的設定${o ? `（${o.download}）` : ""}`;
    if (f === "guidance") return v ? String(v) : "沒有";
    return sayValue(`c.${f}`, v);
  };
}
function Plan({ plan, back, send, path }: { plan: ApplyPlan; back: () => void; send: (ids: string[]) => Promise<ApplyPlan>; path: string }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const will = plan.courses.filter((x) => x.change.length);
  const [ids, setIds] = useState(will.slice(0, MAX).map((x) => x.id));
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await send(ids);
      const fresh = () => refresh(path, "/find", "/series", "/courses", "/studio/courses");
      void fresh();
      close(() => (r.undo ? undoBar(r.undo, fresh) : flashText("本來就都一樣，沒有要改的")));
    } catch (e) {
      flashFail(e);
      setBusy(false);
    }
  };
  return (
    <>
      {will.length ? null : <Text>其他的卡本來就是這樣，沒有要改的。按「套用」會記起來，之後新增的卡會自動帶好。</Text>}
      {will.length > MAX ? <Text>要改的有 {will.length} 張，一次最多 {MAX} 張：先套用這些，再做一次就輪到後面的。</Text> : null}
      {plan.courses.map((x) => {
        const say = [x.change.length ? `會改：${x.change.map((k) => COURSE_LABEL[k as keyof CourseFields] ?? k).join("、")}` : "不用改", x.skip].filter(Boolean).join("；");
        return x.change.length ? (
          <Check key={x.id} label={x.title} sub={say} value={ids.includes(x.id)} onChange={(on) => setIds(on ? [...ids, x.id] : ids.filter((k) => k !== x.id))} />
        ) : (
          <Text key={x.id} variant="caption" tone="muted">
            {x.title}：{say}
          </Text>
        );
      })}
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth variant="cancel" label="回上一步" disabled={busy} onPress={back} />
        </View>
        <View style={{ flex: 1 }}>
          <Button fullWidth label={ids.length ? `套用到 ${ids.length} 張` : "套用"} loading={busy} disabled={(!!will.length && !ids.length) || ids.length > MAX} onPress={() => void run()} />
        </View>
      </View>
    </>
  );
}
