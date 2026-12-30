/** 等審核的：一個人一張卡，中心和獎銜各一件。可以一張一張按，也可以勾好幾位一起按。 */
import { useState } from "react";
import { View } from "react-native";
import { put } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, Button, Card, CardGrid, CheckBox, EmptyState, Icon, NoNameTag, Press, Text } from "@kit/ui";
import type { Review } from "@shared/id-api.ts";
import { agoText } from "@shared/time.ts";
import { act, freshId } from "../data.ts";
import { numberSay } from "../member-line.tsx";
import { type Piece, Two } from "../two.tsx";
import { type Ask, byMember, FIELD_SAY, type Hint, hintsOf } from "./asks.ts";
import { WhySheet } from "./why-sheet.tsx";

export const WAITING = "/id/review/list";
/** 先從畫面拿掉，不用等伺服器回來；沒按成再換回來。 */
async function decide(list: readonly Review[], ids: readonly string[], ok: boolean, why = ""): Promise<void> {
  put(WAITING, { list: list.filter((r) => !ids.includes(r.id)) });
  const r = await act<{ done: number; skipped: number }>("review/decide", { ids, ok, ...(why ? { why } : {}) }, ok ? "通過了" : "退回了");
  if (!r) freshId();
}
export function useWaiting(list: Review[]): Piece {
  const { sp } = useTheme();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [back, setBack] = useState<{ who: string; ids: string[] } | null>(null);
  const asks = byMember(list);
  const on = asks.filter((a) => picked.has(a.member.id));
  const idsOf = (some: readonly Ask[]) => some.flatMap((a) => a.items.map((r) => r.id));
  const flip = (id: string) => setPicked((s) => new Set(s.has(id) ? [...s].filter((x) => x !== id) : [...s, id]));
  const run = (ids: string[], ok: boolean, why?: string) => {
    setPicked(new Set());
    void decide(list, ids, ok, why);
  };
  if (!asks.length) return { body: <EmptyState icon="ph-check-circle-fill" title="都審完了" body="有人送出中心或獎銜，會出現在這裡，也會放進「今天」。" /> };
  const footer = on.length ? (
    <Two>
      <Button fullWidth variant="secondary" label={`退回 ${on.length} 位`} onPress={() => setBack({ who: on.length > 1 ? ` ${on.length} 位` : on[0]!.member.name, ids: idsOf(on) })} />
      <Button fullWidth label={`通過 ${on.length} 位`} onPress={() => run(idsOf(on), true)} />
    </Two>
  ) : undefined;
  const body = (
    <View style={{ gap: sp(12) }}>
      {asks.length > 1 ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
          <Text tone="muted" style={{ flex: 1 }}>
            {on.length ? `勾了 ${on.length} 位` : "勾好幾位，可以一起按"}
          </Text>
          <Button size="small" variant="ghost" label={on.length === asks.length ? "都不勾" : "全部勾"} onPress={() => setPicked(on.length === asks.length ? new Set() : new Set(asks.map((a) => a.member.id)))} />
        </View>
      ) : null}
      <CardGrid min={330} max={3}>
        {asks.map((a) => (
          <One key={a.member.id} a={a} on={picked.has(a.member.id)} onPick={() => flip(a.member.id)} onOk={(ids) => run(ids, true)} onBack={(ids) => setBack({ who: a.member.name, ids })} />
        ))}
      </CardGrid>
      {back ? <WhySheet who={back.who} onBack={(why) => run(back.ids, false, why)} onClose={() => setBack(null)} /> : null}
    </View>
  );
  return { body, footer };
}

const HINT: Record<Hint["tone"], { icon: "checkmark-circle" | "alert-circle" | "ellipse-outline" }> = { good: { icon: "checkmark-circle" }, warn: { icon: "alert-circle" }, plain: { icon: "ellipse-outline" } };
function One({ a, on, onPick, onOk, onBack }: { a: Ask; on: boolean; onPick: () => void; onOk: (ids: string[]) => void; onBack: (ids: string[]) => void }) {
  const { c, sz, sp } = useTheme();
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const ids = a.items.map((r) => r.id).filter((id) => !off.has(id));
  const m = a.member;
  const sub = [numberSay(m.numbers), `${agoText(a.since)}送的`].filter(Boolean).join("・");
  return (
    <Card gap={10}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <Press label={`勾選 ${m.name}`} role="checkbox" aria-checked={on} onPress={onPick} style={{ width: sz(44), height: sz(48), marginLeft: -sp(8), marginRight: -sp(6), alignItems: "center", justifyContent: "center" }}>
          <CheckBox on={on} />
        </Press>
        <Press href={`/admin/people/${m.id}`} label={`看 ${m.name} 的資料`} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(48) }}>
          <Avatar name={m.name} src={m.avatar} size={46} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="headline" lines={1}>
              {m.name}
            </Text>
            <Text variant="callout" tone="muted" lines={1}>
              {sub}
            </Text>
          </View>
          {m.noName ? <NoNameTag /> : null}
        </Press>
      </View>
      {a.items.map((r) => (
        <Item key={r.id} r={r} on={!off.has(r.id)} onFlip={a.items.length > 1 ? () => setOff((s) => new Set(s.has(r.id) ? [...s].filter((x) => x !== r.id) : [...s, r.id])) : undefined} />
      ))}
      <View style={{ gap: sp(4) }}>
        {hintsOf(a).map((h) => (
          <View key={h.text} style={{ flexDirection: "row", alignItems: "center", gap: sp(6) }}>
            <Icon name={HINT[h.tone].icon} size={16} color={h.tone === "good" ? c.success : h.tone === "warn" ? c.warning : c.textMuted} />
            <Text variant="callout" tone={h.tone === "warn" ? "warning" : h.tone === "good" ? "success" : "muted"} style={{ flex: 1 }}>
              {h.text}
            </Text>
          </View>
        ))}
      </View>
      <Two>
        <Button fullWidth variant="secondary" label="退回" why={ids.length ? undefined : "先勾要退回哪一件"} onPress={() => onBack(ids)} />
        <Button fullWidth label="通過" why={ids.length ? undefined : "先勾要通過哪一件"} onPress={() => onOk(ids)} />
      </Two>
    </Card>
  );
}
/** 一件：想改成什麼、原本是什麼。兩件的時候可以只按其中一件。 */
function Item({ r, on, onFlip }: { r: Review; on: boolean; onFlip?: () => void }) {
  const { c, sz, sp } = useTheme();
  const body = (
    <>
      <Text variant="callout" tone="muted" style={{ width: sz(r.field === "consumer" ? 92 : 44) }}>
        {FIELD_SAY[r.field]}
      </Text>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold>{r.field === "consumer" ? "想用安麗會員消費者的身分" : r.to}</Text>
        {r.from ? (
          <Text variant="callout" tone="muted">
            原本是 {r.from}
          </Text>
        ) : null}
      </View>
    </>
  );
  const style = { flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(8), paddingHorizontal: sp(12), borderRadius: 12, backgroundColor: c.surfaceMuted, opacity: on ? 1 : 0.55, minHeight: sz(48) } as const;
  if (!onFlip) return <View style={style}>{body}</View>;
  return (
    <Press role="checkbox" aria-checked={on} label={`${FIELD_SAY[r.field]}這一件要不要一起按`} onPress={onFlip} style={style}>
      <CheckBox on={on} />
      {body}
    </Press>
  );
}
