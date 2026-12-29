/** 聊天視窗的 AI 回答分三頁：回答、原聲、課程。課很多的時候只放前三堂，其餘開整頁清單找（杜杜龍 2026-12-28）。 */
import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, Chips, Field, flashText, Icon, Press, Text, useSheetDismiss } from "@kit/ui";
import type { AskCite, AskRow } from "@shared/asks.ts";
import { clock as clockText } from "@shared/time.ts";
import { player } from "@/features/play/player/store";
import { atSec } from "../admin/fixes/part.ts";
import type { ChatColors } from "../chat/look.ts";
import { Arrows } from "./arrows.tsx";

const FIRST = 3;
type Lesson = AskCite & { count: number };
/** 同一堂的原聲放在一起，順序照 AI 引用的先後。 */
const byLesson = (cites: readonly AskCite[]): AskCite[][] => {
  const map = new Map<string, AskCite[]>();
  for (const x of cites) map.set(x.lesson, [...(map.get(x.lesson) ?? []), x]);
  return [...map.values()];
};

export function Tabbed({ row, colors, reading, children }: { row: AskRow; colors: ChatColors; reading: boolean; /** 「回答」那一頁。 */ children: ReactNode }) {
  const { c, sp, sz } = useTheme();
  const [tab, setTab] = useState(0);
  // 開始唸就回到回答，邊聽邊看。
  useEffect(() => void (reading && setTab(0)), [reading]);
  const groups = byLesson(row.cites);
  const lessons: Lesson[] = groups.map((g) => ({ ...g[0]!, count: g.length }));
  const tabs = [
    ["回答", null],
    ["原聲", row.cites.length],
    ["課程", lessons.length],
  ] as const;
  return (
    <>
      {row.fixed ? null : (
        <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: c.border }}>
          {tabs.map(([label, n], i) => (
            <Press
              key={label}
              label={n === null ? label : `${label}（${n}）`}
              aria-pressed={tab === i}
              aria-disabled={n === 0}
              onPress={() => (n === 0 ? flashText("這一題沒有相關的原聲和課程", "plain") : setTab(i))}
              style={{ flex: 1, minHeight: sz(40), alignItems: "center", justifyContent: "center", backgroundColor: tab === i ? c.dangerFill : "transparent", opacity: n === 0 ? 0.4 : 1 }}
            >
              <Text bold={tab === i} lines={1} style={{ color: tab === i ? c.textOnAccent : colors.theirsText, fontSize: 15 }}>
                {n === null ? label : `${label}（${n}）`}
              </Text>
            </Press>
          ))}
        </View>
      )}
      <View style={{ paddingHorizontal: 13, paddingVertical: 10, gap: sp(6) }}>
        {tab === 1 ? <Quotes groups={groups} colors={colors} /> : tab === 2 ? <Courses lessons={lessons} colors={colors} /> : children}
        {row.note ? (
          <Text fixed lines={1} style={{ color: colors.hint, fontSize: 12, lineHeight: 17, textAlign: "right" }}>
            {row.note}
          </Text>
        ) : null}
      </View>
    </>
  );
}
/** 按時間：從那一句開始播，並打開那一堂（按返回就回到對話）。還不能播的帶去看原因；文件開到那一頁。 */
function hear(x: AskCite): void {
  if (x.gate) return go(x.path);
  if (x.sec === null) return go(x.doc ? `${x.path}${x.path.includes("?") ? "&" : "?"}d=${encodeURIComponent(x.doc.file)}&p=${x.doc.page}` : x.path);
  void player.openLesson(x.lesson, { on: x.course, sec: x.sec, say: "跳到這一句" });
  go(atSec(x.path, x.sec));
}
const whenText = (x: AskCite): string => (x.sec === null ? (x.doc ? `第 ${x.doc.page} 頁` : "看") : clockText(Math.max(0, x.sec - x.start)));
function Quotes({ groups, colors }: { groups: readonly AskCite[][]; colors: ChatColors }) {
  const { c, sp, sz } = useTheme();
  return (
    <>
      {groups.map((g) => (
        <View key={g[0]!.lesson} style={{ gap: sp(5) }}>
          <Text lines={2} style={{ color: colors.side, fontSize: 14, lineHeight: 19 }}>
            {g[0]!.title}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(6) }}>
            {g.map((x, i) => (
              <Press key={i} label={`${x.gate ?? (x.sec === null ? "看" : "從這裡開始聽")}：${x.title} ${whenText(x)}`} onPress={() => hear(x)} style={{ minHeight: sz(40), flexDirection: "row", alignItems: "center", gap: sp(5), paddingHorizontal: sp(12), borderRadius: 20, borderWidth: 1, borderColor: c.border }}>
                <Icon name={x.gate ? "lock-closed-outline" : x.sec === null ? "document-text-outline" : "play"} size={15} color={colors.theirsText} />
                <Text style={{ color: colors.theirsText, fontSize: 14 }}>{whenText(x)}</Text>
              </Press>
            ))}
          </View>
          {g[0]!.gate ? <Text style={{ color: colors.hint, fontSize: 12 }}>{g[0]!.gate}</Text> : null}
        </View>
      ))}
    </>
  );
}
function CourseRow({ x, ink, sub }: { x: Lesson; ink: string; sub: string }) {
  const { c, sp, sz } = useTheme();
  const close = useSheetDismiss();
  return (
    <Press label={`看這一堂：${x.title}${x.gate ? `，${x.gate}` : ""}`} squeeze="row" onPress={() => close(() => go(x.path))} style={{ minHeight: sz(52), flexDirection: "row", alignItems: "center", gap: sp(9), borderBottomWidth: 1, borderBottomColor: c.border, paddingVertical: sp(6), opacity: x.gate ? 0.6 : 1 }}>
      <View style={{ width: 44, height: 32, borderRadius: 7, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceMuted }}>
        <Icon name={x.gate ? "lock-closed-outline" : "play"} size={15} color={c.text} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text lines={2} style={{ color: ink, fontSize: 14, lineHeight: 19 }}>
          {x.title}
        </Text>
        <Text lines={1} style={{ color: c.textMuted, fontSize: 12, lineHeight: 16 }}>
          {x.gate ?? sub}
        </Text>
      </View>
      {x.gate ? null : <Icon name="chevron-forward" size={15} color={c.textMuted} />}
    </Press>
  );
}
function Courses({ lessons, colors }: { lessons: readonly Lesson[]; colors: ChatColors }) {
  const { c, sz } = useTheme();
  const [all, setAll] = useState(false);
  return (
    <View>
      {lessons.slice(0, FIRST).map((x) => (
        <CourseRow key={x.lesson} x={x} ink={colors.theirsText} sub={`原聲 ${x.count} 段`} />
      ))}
      {lessons.length > FIRST ? (
        <Press label={`看全部 ${lessons.length} 堂`} onPress={() => setAll(true)} style={{ marginTop: 8, minHeight: sz(42), alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: c.border }}>
          <Text bold style={{ color: colors.theirsText, fontSize: 15 }}>{`看全部 ${lessons.length} 堂`}</Text>
        </Press>
      ) : null}
      {all ? <AllCourses lessons={lessons} onClose={() => setAll(false)} /> : null}
    </View>
  );
}
/** 整頁清單：搜尋、左右切換系列、依系列分組。 */
function AllCourses({ lessons, onClose }: { lessons: readonly Lesson[]; onClose: () => void }) {
  const { c, sp } = useTheme();
  const [q, setQ] = useState("");
  const [series, setSeries] = useState("");
  const names = [...new Set(lessons.map((x) => x.series))];
  const found = lessons.filter((x) => (!series || x.series === series) && `${x.title}${x.series}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <BottomSheet title={`課程 ${lessons.length} 堂`} tall onClose={onClose}>
      <View style={{ gap: sp(10) }}>
        <Field label="搜尋課程" value={q} onChange={setQ} />
        {names.length > 1 ? (
          <Arrows>
            <Chips label="系列" value={series} onChange={setSeries} options={[{ key: "", label: "全部", count: lessons.length }, ...names.map((n) => ({ key: n, label: n, count: lessons.filter((x) => x.series === n).length }))]} />
          </Arrows>
        ) : null}
        {names
          .filter((n) => found.some((x) => x.series === n))
          .map((n) => (
            <View key={n}>
              <Text variant="callout" tone="muted">
                {n}
              </Text>
              {found
                .filter((x) => x.series === n)
                .map((x) => (
                  <CourseRow key={x.lesson} x={x} ink={c.text} sub={`原聲 ${x.count} 段`} />
                ))}
            </View>
          ))}
        {found.length ? null : <Text tone="muted">找不到</Text>}
      </View>
    </BottomSheet>
  );
}
