/** 修改重點和小測驗：只有可以編這門課的人看得到。存了大家馬上看到新的，五秒內可以復原。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, put, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Check, EditSheet, Field, flashText, Fold, IconButton, Text, undoBar, type UndoInfo } from "@kit/ui";
import { CARDS, checkCards, type KeyPoint, type LessonCards, type QuizItem } from "@shared/asks.ts";
import { TimeField } from "../studio/time-field.tsx";
import { type CardsOf, cardsPath } from "./cards.tsx";

type Point = KeyPoint & { id: number };
type Item = QuizItem & { id: number };
let last = 0;
const mark = <T extends object>(x: T): T & { id: number } => ({ ...x, id: ++last });
const bare = <T extends { id: number }>({ id: _, ...x }: T): Omit<T, "id"> => x;

export default function EditCards({ at, d, onClose }: { at: CardsOf; d: LessonCards; onClose: () => void }) {
  const { sp } = useTheme();
  const [points, setPoints] = useState<Point[]>(() => d.points.map(mark));
  const [quiz, setQuiz] = useState<Item[]>(() => d.quiz.map(mark));
  const now = { points: points.map(bare) as KeyPoint[], quiz: quiz.map(bare) as QuizItem[] };
  const dirty = JSON.stringify(now) !== JSON.stringify({ points: d.points, quiz: d.quiz });
  const path = cardsPath(at.id);
  const save = async () => {
    try {
      const { undo, ...next } = await api<LessonCards & { undo: UndoInfo }>("PUT", path, { ...now, ver: d.ver });
      put(path, next);
      undoBar(undo, () => void refresh(path));
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    }
  };
  const point = (id: number, to: Partial<KeyPoint>) => setPoints((list) => list.map((p) => (p.id === id ? { ...p, ...to } : p)));
  const item = (id: number, to: Partial<QuizItem>) => setQuiz((list) => list.map((q) => (q.id === id ? { ...q, ...to } : q)));
  const move = (i: number, by: number) =>
    setPoints((list) => {
      const next = [...list];
      const [x] = next.splice(i, 1);
      next.splice(i + by, 0, x!);
      return next;
    });
  // 教材切過頭尾的：畫面上的時間從 0:00 開始，存的是影片原始的秒數。
  const sec = (v: number | null): number | null => (v === null ? null : Math.max(0, v - d.start));
  return (
    <EditSheet tall title="修改重點和小測驗" subtitle={at.title} dirty={dirty} why={dirty ? (checkCards(now.points, now.quiz) ?? undefined) : undefined} onSave={save} onClose={onClose}>
      {points.map((p, i) => (
        <Fold key={p.id} title={`${i + 1}. ${p.title || "新的重點"}`} defaultOpen={!p.title}>
          <View style={{ gap: sp(10) }}>
            <Field label="標題" value={p.title} max={CARDS.title} onChange={(title) => point(p.id, { title })} />
            <Field label="說明" value={p.text} max={CARDS.text} multiline rows={3} onChange={(text) => point(p.id, { text })} />
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: sp(10) }}>
              <TimeField label="從幾分幾秒開始" value={sec(p.sec)} max={0} blank="不跳" onChange={(n) => point(p.id, { sec: n + d.start })} />
              <View style={{ flexDirection: "row" }}>
                <IconButton icon="chevron-up" label="往上移" disabled={!i} onPress={() => move(i, -1)} />
                <IconButton icon="chevron-down" label="往下移" disabled={i === points.length - 1} onPress={() => move(i, 1)} />
                <IconButton icon="trash-outline" label="刪掉這個重點" danger onPress={() => setPoints((list) => list.filter((x) => x.id !== p.id))} />
              </View>
            </View>
          </View>
        </Fold>
      ))}
      <Button variant="secondary" icon="ph-plus-bold" label="加一個重點" disabled={points.length >= CARDS.points} why={points.length >= CARDS.points ? `最多 ${CARDS.points} 個重點` : undefined} onPress={() => setPoints((list) => [...list, mark({ title: "", text: "", sec: null })])} />
      {quiz.map((q, i) => (
        <Fold key={q.id} title={`第 ${i + 1} 題：${q.q || "新的題目"}`} defaultOpen={!q.q}>
          <View style={{ gap: sp(10) }}>
            <Field label="題目" value={q.q} max={CARDS.q} multiline rows={2} onChange={(v) => item(q.id, { q: v })} />
            {q.options.map((o, n) => (
              <View key={n} style={{ flexDirection: "row", alignItems: "flex-end", gap: sp(8) }}>
                <View style={{ flex: 1 }}>
                  <Field label={`選項 ${n + 1}`} value={o} max={CARDS.option} onChange={(v) => item(q.id, { options: q.options.map((x, k) => (k === n ? v : x)) })} />
                </View>
                <Check label="正確" value={q.right === n} onChange={() => item(q.id, { right: n })} />
              </View>
            ))}
            <Field label="為什麼" value={q.why} max={CARDS.why} multiline rows={2} onChange={(v) => item(q.id, { why: v })} />
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: sp(10) }}>
              <TimeField label="答案在幾分幾秒" value={sec(q.sec)} max={0} blank="不跳" onChange={(n) => item(q.id, { sec: n + d.start })} />
              <IconButton icon="trash-outline" label="刪掉這一題" danger onPress={() => setQuiz((list) => list.filter((x) => x.id !== q.id))} />
            </View>
          </View>
        </Fold>
      ))}
      {quiz.length < CARDS.quiz ? <Button variant="secondary" icon="ph-plus-bold" label="加一題小測驗" onPress={() => setQuiz((list) => [...list, mark({ q: "", options: ["", "", ""], right: 0, why: "", sec: null })])} /> : null}
      <Text variant="caption" tone="muted">
        存了以後大家馬上看到新的；五秒內可以按「復原」。
      </Text>
    </EditSheet>
  );
}
