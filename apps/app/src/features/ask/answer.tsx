/** 一題問答：右邊綠色泡泡是問題，下面白卡是 AI 的回答和「聽他原本怎麼說」——點了從那一句開始播。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, copyText, Icon, type IconName, Menu, Press, Spinner, Text, useSheetDismiss } from "@kit/ui";
import type { AskBoard, AskCite, AskFace, AskRow } from "@shared/asks.ts";
import { clock as clockText } from "@shared/time.ts";
import { clock, player, playing } from "@/features/play/player/store";
import { atSec } from "../admin/fixes/part.ts";
import { AiFace } from "./ai-face.tsx";
import { type AskAt, askPath, dropAsk } from "./store.ts";
import { AnswerTools } from "./tools.tsx";

export function Question({ text }: { text: string }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ alignSelf: "flex-end", maxWidth: "86%", backgroundColor: c.accent, borderRadius: 18, borderBottomRightRadius: 4, paddingHorizontal: sp(16), paddingVertical: sp(11) }}>
      <Text bold style={{ color: c.textOnAccent }}>
        {text}
      </Text>
    </View>
  );
}
/** 誰在回答：「AI 模擬 林示範 的回答」。 */
function Who({ at, face }: { at: AskAt; face: AskFace | null }) {
  const { sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(14) }}>
      <AiFace face={face} />
      <Text variant="callout" tone="muted" style={{ flex: 1 }}>
        {face ? "AI 模擬 " : "AI 讀完"}
        <Text variant="callout" bold>
          {at.name}
        </Text>
        {face ? " 的回答" : "的回答"}
      </Text>
    </View>
  );
}
const STEPS = [
  [0, (at: AskAt, n: number) => (at.kind === "person" ? `正在讀他的 ${n} 場分享…` : at.kind === "course" ? `正在讀這堂課的 ${n} 支影片…` : "正在讀這一筆的內容…")],
  [4, () => "正在找跟你的問題有關的那幾段…"],
  [10, () => "正在整理回答，大概再十幾秒…"],
  [30, () => "內容比較多，再等一下就好…"],
] as const;
/** 等的時候說它在做什麼。 */
export function useWaitSay(at: AskAt, reads: number, since: number): string {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timers = STEPS.map(([sec], i) => setTimeout(() => setStep(i), Math.max(0, since + sec * 1000 - Date.now())));
    return () => timers.forEach(clearTimeout);
  }, [since]);
  return STEPS[step]![1](at, reads);
}
/** 離開這一頁也沒關係，回來就看得到。 */
export function Waiting({ at, face, reads, since }: { at: AskAt; face: AskFace | null; reads: number; since: number }) {
  const { c, sp } = useTheme();
  const say = useWaitSay(at, reads, since);
  return (
    <Card gap={12}>
      <Who at={at} face={face} />
      <View aria-live="polite" style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <Spinner size={20} color={c.accent} />
        <Text tone="muted" style={{ flex: 1 }}>
          {say}
        </Text>
      </View>
      <Text variant="caption" tone="muted">
        先去看別的也沒關係，做好會留在這裡。
      </Text>
    </Card>
  );
}
export type AnswerProps = {
  at: AskAt;
  row: AskRow;
  board: AskBoard;
  face: AskFace | null;
  /** 這一頁就在看的那一門課：在這裡播，不用離開。 */
  here?: string;
  /** 沒有成功的：再問一次（不能再問的時候是 undefined）。 */
  onAgain?: () => void;
  /** 外面已經有卡片了（「大家問過的」展開）。 */
  bare?: boolean;
};
export function Answer({ at, row, board, face, here, onAgain, bare }: AnswerProps) {
  const { sp } = useTheme();
  const menu = [
    ...(row.answer ? [{ icon: "copy-outline" as IconName, label: "複製回答", onPress: () => void copyText(`${row.question}\n\n${row.answer}\n\n（AI 整理的${face ? "，不是本人回覆" : ""}）`, "已複製回答") }] : []),
    ...(row.drop ? [{ icon: "trash-outline" as IconName, label: "刪掉這一題", danger: true, onPress: () => void dropAsk(askPath(at), row) }] : []),
  ];
  const body = (
    <>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Who at={at} face={face} />
        </View>
        {menu.length ? <Menu items={menu} label="這一題可以做什麼" /> : null}
      </View>
      {row.state === "failed" ? (
        <View style={{ gap: sp(10) }}>
          <Text tone="danger">{row.why}</Text>
          {onAgain ? <Button variant="secondary" icon="refresh" label="再問一次" onPress={onAgain} /> : null}
        </View>
      ) : (
        <>
          {row.answer.split(/\n{2,}/).map((x, i) => (
            <Text key={i} selectable>
              {x}
            </Text>
          ))}
          {row.cites.length ? <Cites row={row} person={!!face} one={at.kind === "lesson"} here={here} /> : null}
          <Text variant="callout" bold tone="warning">
            {row.fixed ? "這是固定的回覆，不是 AI 寫的" : face ? "AI 整理的，不是本人回覆" : "AI 整理的，以影片講的為準"}
          </Text>
          <AnswerTools at={at} row={row} board={board} here={here} />
        </>
      )}
    </>
  );
  return bare ? <View style={{ gap: sp(12) }}>{body}</View> : <Card gap={12}>{body}</Card>;
}

/** 這一句正在播：播的是這一筆，而且還沒超過這一段太久。 */
const live = (x: AskCite, on: boolean, key: string | undefined, now: number): boolean => on && key === `lesson:${x.lesson}` && x.sec !== null && now >= x.sec - 2 && now < x.sec + 45;
export function Cites({ row, person, one, here }: { row: AskRow; person: boolean; one: boolean; here?: string }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ backgroundColor: c.surfaceMuted, borderRadius: 14, paddingVertical: sp(8) }}>
      <Text variant="callout" bold tone="muted" style={{ paddingHorizontal: sp(14), paddingVertical: sp(4) }}>
        {person ? "聽他原本怎麼說" : "聽原本怎麼說"}
      </Text>
      {row.cites.map((x, i) => (
        <CiteRow key={`${x.lesson}:${x.sec ?? x.doc?.page ?? i}`} x={x} one={one} here={here} />
      ))}
    </View>
  );
}
/** ▶ 哪一場、那一句，右邊是從幾分幾秒開始。正在播就變成暫停，旁邊可以去看影片。 */
export function CiteRow({ x, one, here }: { x: AskCite; /** 只有一支影片：不用寫是哪一場，直接寫那一句。 */ one?: boolean; here?: string }) {
  const { c, sp, sz } = useTheme();
  const close = useSheetDismiss();
  const [on, key] = [playing.use((p) => p.on), playing.use((p) => p.track?.key)];
  const now = clock.use((t) => live(x, on, key, t.time));
  const away = here !== x.course;
  const press = () => {
    // 還不能播的：帶他到那一筆，那裡寫著原因和怎麼報名。
    if (x.gate) return close(() => go(x.path));
    if (x.sec === null) return close(() => go(x.doc ? `${x.path}${x.path.includes("?") ? "&" : "?"}d=${encodeURIComponent(x.doc.file)}&p=${x.doc.page}` : x.path));
    if (now) return player.pause();
    void player.openLesson(x.lesson, { on: x.course, sec: x.sec, say: "跳到這一句" });
  };
  const when = x.sec === null ? (x.doc ? `第 ${x.doc.page} 頁` : "") : clockText(Math.max(0, x.sec - x.start));
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Press
        label={x.gate ? `看這一筆：${x.title}，${x.gate}` : now ? "暫停" : `${x.sec === null ? "看" : "從"}${when}${x.sec === null ? "" : "開始聽"}：${x.title}`}
        squeeze="row"
        onPress={press}
        style={{ flex: 1, minWidth: 0, minHeight: sz(48), flexDirection: "row", alignItems: "center", gap: sp(10), paddingHorizontal: sp(14), paddingVertical: sp(7) }}
      >
        <Icon name={x.gate ? "lock-closed-outline" : x.sec === null ? "document-text-outline" : now ? "pause" : "play"} size={20} color={now ? c.accentText : c.text} />
        <View style={{ flex: 1, minWidth: 0 }}>
          {one ? null : (
            <Text variant="callout" bold lines={1}>
              {x.title}
            </Text>
          )}
          {x.text ? (
            <Text variant={one ? "callout" : "caption"} tone={one ? "default" : "muted"} lines={one ? 2 : 1}>
              「{x.text}」
            </Text>
          ) : null}
          {x.gate ? (
            <Text variant="caption" tone="muted">
              {x.gate}
            </Text>
          ) : null}
        </View>
        <Text variant="callout" bold tone={x.gate ? "muted" : "accent"}>
          {x.gate ? when : now ? "正在播" : x.sec === null ? when : `${when} 開始`}
        </Text>
      </Press>
      {now && away ? (
        <Press label="看影片" onPress={() => close(() => go(atSec(x.path, x.sec!)))} style={{ minHeight: sz(44), justifyContent: "center", paddingHorizontal: sp(10), marginRight: sp(6), borderRadius: 10, backgroundColor: c.surface }}>
          <Text variant="callout" bold tone="accent">
            看影片
          </Text>
        </Press>
      ) : null}
    </View>
  );
}
