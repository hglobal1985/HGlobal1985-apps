/**
 * 花園的列表模式與面板（杜杜龍 2026-12-10；可整包移除，見 docs/rules/homework-app.md「花園：移除方法」）。
 * 列表模式＝3D 跑不動或想快速看的時候用：浮島（主島、各組、大家）→ 每個人的花圃（幾朵花、感謝鈕）。
 * 面板：花圃（每朵花、誰感謝過他、刪除）、送花（種類、80 字以內的話）、最近刪除（還原／永久刪除）。
 */
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { api } from "@/api/client";
import { Avatar, Btn, Card, Chip, Empty, Field, flash, flashError, Loading, Note, Seg, Sheet, confirmSheet } from "@/kit";
import { useData } from "@/state/session";
import {
  FLOWER_KIND_LABEL,
  FLOWER_KIND_NOTE,
  FLOWER_KINDS,
  FLOWER_LIMITS,
  FLOWER_PUBLIC_NOTE,
  type FlowerDeletedItem,
  type FlowerGardenView,
  type FlowerItem,
  type FlowerKind,
  type FlowerPlot,
  type FlowerPlotDetail,
  type FlowerRole,
  type FlowerSendResult,
} from "../../../homework-api/src/flower-garden/contract";

export const INK = "#4a3a5a";
export const KIND_EMOJI: Record<FlowerKind, string> = { thanks: "🌼", praise: "🌷", big: "🌻" };
const ROLE_LABEL: Record<FlowerRole, string | null> = { manager: "班主任", teacher: "助教", student: null };
const chars = (s: string) => Array.from(s).length;
const md = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

/** 今天還能送幾朵（顯示在列表上方與送花面板）。 */
export function quotaText(me: FlowerGardenView["me"]): string {
  return `今天還可以送 ${me.leftToday} 朵・本週大力表揚還有 ${me.bigLeft} 次`;
}

/** 列表模式：浮島 → 花圃。 */
export function FlowerList({ view, onOpen, onThank }: { view: FlowerGardenView; onOpen: (p: FlowerPlot) => void; onThank: (p: FlowerPlot) => void }) {
  const me = view.me;
  return (
    <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 48, maxWidth: 720, width: "100%", alignSelf: "center" }}>
      {me.inCourse ? <Note>{quotaText(me)}</Note> : <Note tone="wait">你不是這門課程的成員，只能參觀。</Note>}
      {view.islands.length ? null : <Empty title="這門課程還沒有人" />}
      {view.islands.map((isl) => (
        <Card key={isl.id}>
          <Text style={{ fontSize: 18, fontWeight: "900", color: INK, marginBottom: 6 }}>
            {isl.kind === "main" ? "🏝️ " : isl.kind === "all" ? "🌍 " : "🌱 "}
            {isl.name}（{isl.plots.length} 人）
          </Text>
          {isl.plots.map((p) => (
            <View key={p.memberId} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, borderTopWidth: 1, borderColor: "#e8dcc8" }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`看${p.name}的花圃`} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }} onPress={() => onOpen(p)}>
                <Avatar name={p.name} url={p.avatarUrl} sizePx={40} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: "800", color: INK }}>
                    {p.name}
                    {p.mine ? "（你）" : ""}
                    {ROLE_LABEL[p.role] ? `・${ROLE_LABEL[p.role]}` : ""}
                  </Text>
                  <Text style={{ fontSize: 13, color: INK, opacity: 0.75 }}>
                    {p.count ? `${"🌸".repeat(Math.min(p.count, 5))} ${p.count} 朵` : "還沒有花"}
                    {p.hidden ? "・已隱藏" : ""}
                  </Text>
                </View>
              </Pressable>
              {!me.inCourse ? null : p.thankedToday ? (
                <Text style={{ fontSize: 13, fontWeight: "800", color: INK, opacity: 0.6 }}>今天已感謝</Text>
              ) : me.leftToday > 0 ? (
                <Btn small flex={false} label={p.mine ? "感謝自己" : "感謝"} onPress={() => onThank(p)} />
              ) : null}
            </View>
          ))}
        </Card>
      ))}
    </ScrollView>
  );
}

/** 花圃面板：每朵花、誰感謝過他（可篩選）、刪除。 */
export function PlotSheet({ cid, memberId, me, onClose, onThank, onChanged }: { cid: string; memberId: string; me: FlowerGardenView["me"]; onClose: () => void; onThank: (p: { memberId: string; name: string; mine: boolean }) => void; onChanged: () => void }) {
  const d = useData<FlowerPlotDetail>(`/flower-garden/${cid}/plots/${memberId}`);
  const [who, setWho] = useState<string | null>(null);
  const thankers = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of d.data?.flowers ?? []) if (!f.self) m.set(f.from, f.fromName);
    return [...m];
  }, [d.data]);
  const p = d.data?.plot;
  const list = (d.data?.flowers ?? []).filter((f) => !who || f.from === who);
  const remove = async (f: FlowerItem) => {
    if (!(await confirmSheet("刪除這朵花？", "會先移到「最近刪除」，30 天內可以還原。", "刪除", true))) return; // danger-ok: 先移到最近刪除，30 天內可還原
    try {
      await api("DELETE", `/flower-garden/thanks/${f.id}`);
      flash("已移到最近刪除");
      await d.reload();
      onChanged();
    } catch (e) {
      flashError(e);
    }
  };
  return (
    <Sheet open onClose={onClose} title={p ? `${p.name}${p.mine ? "（你）" : ""}的花圃` : "花圃"}>
      {!p ? (
        d.error ? <Note tone="bad">{d.error}</Note> : <Loading />
      ) : (
        <>
          <Text style={{ fontSize: 14, color: INK }}>
            收到 {p.count} 朵花・被 {p.thankers} 個人感謝過
          </Text>
          {p.hidden ? <Note tone="wait">已隱藏（只有你和班主任看得到）</Note> : null}
          {me.inCourse && p.thankedToday ? <Note>{`你今天已經感謝過${p.mine ? "自己" : "他"}了，明天可以再送。`}</Note> : null}
          {me.inCourse && !p.thankedToday && me.leftToday > 0 ? <Btn label={p.mine ? "感謝自己" : `感謝${p.name}`} onPress={() => onThank(p)} /> : null}
          {thankers.length ? (
            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 14, fontWeight: "800", color: INK }}>誰感謝過他</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Chip label="全部" tone={who === null ? "ok" : "plain"} onPress={() => setWho(null)} />
                {thankers.map(([id, name]) => (
                  <Chip key={id} label={name} tone={who === id ? "ok" : "plain"} onPress={() => setWho(who === id ? null : id)} />
                ))}
              </View>
            </View>
          ) : null}
          {list.length ? null : <Note>還沒有花。</Note>}
          {list.map((f) => (
            <View key={f.id} style={{ flexDirection: "row", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderColor: "#e8dcc8" }}>
              <Text style={{ fontSize: 26 }}>{KIND_EMOJI[f.kind]}</Text>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 14, fontWeight: "800", color: INK }}>
                  {FLOWER_KIND_LABEL[f.kind]}・{f.self ? "送給自己" : `來自 ${f.fromName}`}・{md(f.day)}
                </Text>
                {f.message ? <Text style={{ fontSize: 15, color: INK }}>{f.message}</Text> : null}
                {f.canDelete ? (
                  <View style={{ alignSelf: "flex-start", marginTop: 4 }}>
                    <Btn small flex={false} kind="cancel" label="刪除這朵花" onPress={() => void remove(f)} />
                  </View>
                ) : null}
              </View>
            </View>
          ))}
        </>
      )}
    </Sheet>
  );
}

/** 送花面板：種類＋一句話（選填、80 字以內、所有登入的人都看得到）。寫了字沒送出，關閉前會先問。 */
export function ThankSheet({ cid, to, me, onClose, onSent }: { cid: string; to: { memberId: string; name: string; mine: boolean }; me: FlowerGardenView["me"]; onClose: () => void; onSent: () => void }) {
  const [kind, setKind] = useState<FlowerKind>("thanks");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const n = chars(msg.trim());
  const send = async () => {
    if (kind === "big" && me.bigLeft <= 0) return flash("這週的大力表揚已經用完了", undefined, true);
    if (n > FLOWER_LIMITS.messageMax) return flash(`那句話最多 ${FLOWER_LIMITS.messageMax} 個字`, undefined, true);
    setBusy(true);
    try {
      await api<FlowerSendResult>("POST", `/flower-garden/${cid}/thanks`, { to: to.memberId, kind, message: msg.trim() });
      flash(to.mine ? "送給自己一朵花，已經盛開了。" : `送給${to.name}一朵花，已經盛開了。`);
      onSent();
      onClose();
    } catch (e) {
      flashError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open onClose={onClose} dirty={!!msg.trim()} title={to.mine ? "感謝自己" : `感謝${to.name}`} footer={<><Btn kind="cancel" label="取消" onPress={onClose} /><Btn label="送出" busy={busy} onPress={() => void send()} /></>}>
      <Seg<FlowerKind> items={FLOWER_KINDS.map((k): [FlowerKind, string] => [k, `${KIND_EMOJI[k]} ${FLOWER_KIND_LABEL[k]}`])} value={kind} onChange={setKind} />
      <Text style={{ fontSize: 13, color: INK, opacity: 0.8 }}>{FLOWER_KIND_NOTE[kind]}{kind === "big" ? `（本週還有 ${me.bigLeft} 次）` : ""}</Text>
      <Field label="想說的話（可以不寫）" value={msg} onChangeText={setMsg} multiline maxLength={FLOWER_LIMITS.messageMax + 20} placeholder="例如：謝謝你幫我整理筆記" />
      <Text style={{ fontSize: 12, color: n > FLOWER_LIMITS.messageMax ? "#c0392b" : INK, opacity: 0.8 }}>
        {FLOWER_PUBLIC_NOTE}・{n}/{FLOWER_LIMITS.messageMax} 字
      </Text>
      <Text style={{ fontSize: 12, color: INK, opacity: 0.7 }}>{quotaText(me)}</Text>
    </Sheet>
  );
}

/** 最近刪除：還原（一般確認）或永久刪除（要輸入 ok）。 */
export function TrashSheet({ cid, onClose, onChanged }: { cid: string; onClose: () => void; onChanged: () => void }) {
  const d = useData<FlowerDeletedItem[]>(`/flower-garden/${cid}/deleted`);
  const act = async (x: FlowerDeletedItem, how: "restore" | "purge") => {
    const ok =
      how === "restore"
        ? await confirmSheet("還原這朵花？", "會回到原本的花圃。", "還原")
        : await confirmSheet("永久刪除這朵花？", "永久刪除後就救不回來了。請輸入 ok 確認。", "永久刪除", true, true);
    if (!ok) return;
    try {
      await api("POST", `/flower-garden/thanks/${x.id}/${how}`);
      flash(how === "restore" ? "已還原" : "已永久刪除");
      await d.reload();
      onChanged();
    } catch (e) {
      flashError(e);
    }
  };
  return (
    <Sheet open onClose={onClose} title="最近刪除">
      <Text style={{ fontSize: 13, color: INK, opacity: 0.8 }}>刪除的花會在這裡放 {FLOWER_LIMITS.trashDays} 天，之後自動永久刪除。</Text>
      {!d.data ? d.error ? <Note tone="bad">{d.error}</Note> : <Loading /> : d.data.length ? null : <Note>沒有最近刪除的花。</Note>}
      {(d.data ?? []).map((x) => (
        <View key={x.id} style={{ gap: 4, paddingVertical: 8, borderTopWidth: 1, borderColor: "#e8dcc8" }}>
          <Text style={{ fontSize: 14, fontWeight: "800", color: INK }}>
            {KIND_EMOJI[x.kind]} {FLOWER_KIND_LABEL[x.kind]}・{x.from === x.to ? `${x.fromName}送給自己` : `${x.fromName} → ${x.toName}`}・{md(x.day)}
          </Text>
          {x.message ? <Text style={{ fontSize: 14, color: INK }}>{x.message}</Text> : null}
          <Text style={{ fontSize: 12, color: INK, opacity: 0.7 }}>
            {x.deletedByName} 刪除・{md(x.purgeOn)} 自動永久刪除
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Btn small kind="danger" label="永久刪除" onPress={() => void act(x, "purge")} />
            <Btn small label="還原" onPress={() => void act(x, "restore")} />
          </View>
        </View>
      ))}
    </Sheet>
  );
}

/** 進花園時有新花：上方小卡「你有 N 朵新花」，看過就告訴伺服器。 */
export function useSeenOnce(cid: string, newCount: number | undefined, active: boolean, reload: () => void): number {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!active || !newCount) return;
    setShown(newCount);
    void api("POST", `/flower-garden/${cid}/seen`).then(reload, () => undefined);
  }, [cid, newCount, active]);
  return shown;
}
