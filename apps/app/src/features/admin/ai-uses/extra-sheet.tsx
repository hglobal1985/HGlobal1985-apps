/** 給某一位：先選人，再選哪一種、每天多幾次。存了馬上生效，五秒內可以復原。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Chips, EditSheet, Field, flashText, SegmentTabs, Stepper, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { PersonRow } from "@shared/admin.ts";
import { AI_USES, type AiExtra, type AiUse, type AiUseRules, type AiUsesView, NO_LIMIT, yearsSince } from "@shared/ai.ts";
import { twDay } from "@shared/time.ts";
import { PersonLine, PersonPick } from "../parts/person-pick.tsx";
import { AI_USES_AT, SHORT } from "./part.ts";
import { numAt } from "./rules.ts";

const KEYS = Object.keys(AI_USES) as AiUse[];
/** 他本來一天可以用多少（照獎銜、年資）。 */
function baseOf(p: PersonRow, use: AiUse, rules: AiUseRules, ranks: AiUsesView["ranks"]): number {
  const r = rules[use];
  if (p.kind !== "partner") return r.others;
  const n = numAt(r, ranks, Math.max(0, ranks.findIndex((x) => x.code === p.rank)));
  return n ? n + yearsSince(p.since, twDay(Date.now())) * r.perYear : 0;
}
export default function ExtraSheet({ view, rules, was, onClose }: { view: AiUsesView; rules: AiUseRules; was: AiExtra | null; onClose: () => void }) {
  const { sp } = useTheme();
  const [pick, setPick] = useState<PersonRow | null>(null);
  const had = useApi<{ items: PersonRow[] }>(was ? withQuery("/admin/people", { ids: was.member, all: "1" }) : null);
  const who = pick ?? had.data?.items[0] ?? null;
  const [use, setUse] = useState<AiUse>(was?.use ?? "askCourse");
  const [free, setFree] = useState(was?.n === NO_LIMIT);
  const [n, setN] = useState(was && was.n > 0 ? was.n : 5);
  const [note, setNote] = useState(was?.note ?? "");
  const unit = AI_USES[use].unit;
  const base = who ? baseOf(who, use, rules, view.ranks) : 0;
  // 同一位、同一種已經給過：存了就是改掉原本的，先說清楚。
  const other = who && !(was && was.member === who.id && was.use === use) ? view.extras.find((x) => x.member === who.id && x.use === use) : undefined;
  const send = async (value: number | null) => {
    const { undo } = await api<{ undo: UndoInfo }>("PUT", `${AI_USES_AT}/extra`, { member: who!.id, use, n: value, note });
    void refresh(AI_USES_AT);
    undoBar(undo, () => refresh(AI_USES_AT));
  };
  const save = () => send(free ? NO_LIMIT : n);
  const drop = async () => {
    try {
      await send(null);
      onClose();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  return (
    <EditSheet title={was ? "單獨給的次數" : "給某一位"} tall saveLabel="儲存" always={!was} dirty={was ? free !== (was.n === NO_LIMIT) || (!free && n !== was.n) || note !== was.note : !!who} why={who ? undefined : "先選一位會員"} onSave={save} onClose={onClose}>
      {who ? <PersonLine p={who} onChange={was ? undefined : () => setPick(null)} /> : was ? null : <PersonPick onPick={setPick} autoFocus />}
      {who ? (
        <>
          {was ? <Text variant="headline">{AI_USES[use].label}</Text> : <Chips label="哪一種" options={KEYS.map((key) => ({ key, label: SHORT[key] }))} value={use} onChange={setUse} />}
          <SegmentTabs options={[{ key: "more", label: "每天多給" }, { key: "free", label: "不限" }]} value={free ? "free" : "more"} onChange={(k) => setFree(k === "free")} />
          {free ? null : <Stepper label="每天多給" value={n} min={1} max={1000} step={unit === "分鐘" ? 10 : 1} unit={` ${unit}`} onChange={setN} />}
          <Text variant="callout" tone="muted">
            {`他照獎銜本來一天${base ? `可以用 ${base} ${unit}` : "不能用"}，這樣${free ? "就不限次數（還是要看全站當天的總上限）" : `一天可以用 ${base + n} ${unit}`}。`}
            {other ? "他已經有單獨給的，存了會換成這一次的。" : ""}
          </Text>
          <Field label="備註（只有後台看得到）" value={note} onChange={setNote} max={100} placeholder="例如：在整理第一場活動的稿子" />
          {was ? (
            <View style={{ marginTop: sp(4) }}>
              <Button fullWidth variant="danger" label="拿掉，照獎銜就好" onPress={() => void drop()} />
            </View>
          ) : null}
        </>
      ) : null}
    </EditSheet>
  );
}
