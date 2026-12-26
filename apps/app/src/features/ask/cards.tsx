/**
 * 重點卡：四到六個重點，每一個都可以從那一句開始播；影片播到哪個重點，那一個會亮起來。
 * 還沒做過的，看得到這一筆的人都可以請 AI 做一次；做好大家直接看，不用再等、也不扣次數。
 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, put, useApi } from "@kit/data";
import { loginSay } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Card, copyText, EmptyState, ErrorView, flashText, Icon, lazyPart, Menu, Press, SkeletonRows, Spinner, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { LessonCards } from "@shared/asks.ts";
import { clock as clockText } from "@shared/time.ts";
import { clock, player, playing } from "@/features/play/player/store";
import { Quiz } from "./quiz.tsx";

const EditCards = lazyPart(() => import("./cards-edit"));
export type CardsOf = { /** 教材編號。 */ id: string; /** 在哪一門課打開的。 */ on: string; title: string };
export const cardsPath = (id: string): string => `/cards/${encodeURIComponent(id)}`;
/** 從這一秒開始播（影片原始的秒數）。 */
export const playAt = (at: CardsOf, sec: number, say: string): void => void player.openLesson(at.id, { on: at.on, sec, say });

/** 重點、小測驗共用：還沒做的邀請、正在做、做好了。 */
export function CardsPart({ at, part, onPart }: { at: CardsOf; part: "points" | "quiz"; onPart: (to: "points" | "quiz") => void }) {
  const path = cardsPath(at.id);
  const { data: d, fail, loading, reload } = useApi<LessonCards>(path);
  // 別人正在做的時候每 15 秒看一次；做好就停。
  useApi<LessonCards>(d?.state === "work" ? path : null, { poll: 15 });
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(false);
  if (loading && !d) return <SkeletonRows count={3} />;
  if (!d) return <ErrorView compact fail={fail!} onRetry={reload} />;
  const make = async (again: boolean) => {
    setBusy(true);
    try {
      const { undo, ...next } = await api<LessonCards & { undo?: UndoInfo }>("POST", path, { again }, { timeout: 100_000 });
      put(path, next);
      if (undo) undoBar(undo, reload);
      else if (next.state === "done" && !next.why) flashText("做好了，大家都看得到", "good");
      else if (next.why) flashText(next.why, "bad");
    } catch (e) {
      flashText(errorText(e), "bad");
      void reload();
    }
    setBusy(false);
  };
  if (busy || (d.state === "work" && !d.points.length)) return <Making />;
  if (!d.points.length) return <Invite d={d} onMake={() => void make(false)} />;
  const text = d.points.map((p, i) => `${i + 1}. ${p.title}${p.text ? `\n${p.text}` : ""}`).join("\n\n");
  const menu = (
    <Menu
      label="重點可以做什麼"
      items={[
        { icon: "copy-outline", label: "複製重點", onPress: () => void copyText(`${at.title}\n\n${text}`, "已複製重點") },
        d.can.edit && { icon: "ph-pencil-simple-bold", label: "修改重點和小測驗", onPress: () => setEdit(true) },
        d.can.edit && { icon: "ph-sparkle-bold", label: "請 AI 重做一次", sub: "新的做好才會換掉現在這一份", why: d.can.why || undefined, onPress: () => void make(true) },
      ]}
    />
  );
  return (
    <View style={{ gap: 12 }}>
      {part === "points" ? <Points at={at} d={d} menu={menu} onQuiz={d.quiz.length ? () => onPart("quiz") : undefined} /> : <Quiz at={at} d={d} menu={menu} onPoints={() => onPart("points")} />}
      {edit ? <EditCards at={at} d={d} onClose={() => setEdit(false)} /> : null}
    </View>
  );
}
function Making() {
  const { c, sp } = useTheme();
  return (
    <Card>
      <View aria-live="polite" style={{ flexDirection: "row", alignItems: "center", gap: sp(12), paddingVertical: sp(6) }}>
        <Spinner size={24} color={c.accent} />
        <View style={{ flex: 1 }}>
          <Text bold>AI 正在讀逐字稿、整理重點…</Text>
          <Text variant="callout" tone="muted">
            大約半分鐘。先去看別的也沒關係，做好會留在這裡。
          </Text>
        </View>
      </View>
    </Card>
  );
}
function Invite({ d, onMake }: { d: LessonCards; onMake: () => void }) {
  const left = d.left.max !== null && d.left.left !== null ? `今天還可以請 AI 做 ${d.left.left} 次` : undefined;
  return (
    <Card>
      <EmptyState
        compact
        icon="ph-sparkle"
        title={d.state === "failed" ? "這次沒有做成功" : "還沒有整理重點"}
        body={d.state === "failed" ? d.why : "AI 讀完以後，整理成幾個重點和三題小測驗，大約半分鐘。做好以後大家都看得到。"}
        action={<Button icon="ph-sparkle-bold" label={d.state === "failed" ? "再試一次" : "請 AI 整理"} sub={d.can.make ? left : undefined} disabled={!d.can.make} why={d.can.why ? loginSay(d.can.why) : undefined} onPress={onMake} />}
      />
    </Card>
  );
}
function Points({ at, d, menu, onQuiz }: { at: CardsOf; d: LessonCards; menu: React.ReactNode; onQuiz?: () => void }) {
  const { c, sp, sz } = useTheme();
  const mine = playing.use((p) => p.track?.key === `lesson:${at.id}`);
  // 影片播到哪個重點了（後面的重點可能先講到，找時間最接近的那一個）。
  const now = clock.use((t) => (mine ? d.points.reduce((best, p, i) => (p.sec !== null && p.sec <= t.time + 1 && (best < 0 || p.sec >= d.points[best]!.sec!) ? i : best), -1) : -1));
  return (
    <Card gap={0}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text variant="headline" style={{ flex: 1 }}>
          {d.points.length} 個重點
        </Text>
        {menu}
      </View>
      {d.points.map((p, i) => {
        const on = i === now;
        const body = (
          <>
            <View style={{ width: sz(28), height: sz(28), borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.accent : c.accentSoft }}>
              <Text fixed bold style={{ color: on ? c.textOnAccent : c.accentText, fontSize: sz(15), lineHeight: sz(20) }}>
                {i + 1}
              </Text>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text bold>{p.title}</Text>
              {p.text ? <Text>{p.text}</Text> : null}
              {p.sec === null ? null : (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
                  <Icon name="play" size={14} color={c.accentText} />
                  <Text variant="callout" bold tone="accent">
                    {clockText(Math.max(0, p.sec - d.start))} 開始
                  </Text>
                </View>
              )}
            </View>
          </>
        );
        const look = { flexDirection: "row", gap: sp(12), paddingVertical: sp(12), borderTopWidth: 1, borderColor: c.border } as const;
        return p.sec === null ? (
          <View key={i} style={look}>
            {body}
          </View>
        ) : (
          <Press key={i} label={`從這個重點開始播：${p.title}`} squeeze="row" onPress={() => playAt(at, p.sec!, "跳到這個重點")} style={look}>
            {body}
          </Press>
        );
      })}
      {onQuiz ? (
        <View style={{ paddingTop: sp(12), borderTopWidth: 1, borderColor: c.border }}>
          <Button variant="secondary" icon="ph-exam-fill" label="做三題小測驗" fullWidth onPress={onQuiz} />
        </View>
      ) : null}
      <Made d={d} />
    </Card>
  );
}
/** 最下面一行：AI 做的，或誰改過。 */
export function Made({ d }: { d: LessonCards }) {
  const { sp } = useTheme();
  return (
    <Text variant="caption" bold tone="warning" style={{ paddingTop: sp(10) }}>
      {d.edited ? `AI 整理的，${d.edited.by ? `${d.edited.by}看過、改過` : "有人看過、改過"}` : "AI 整理的，以影片講的為準"}
    </Text>
  );
}
