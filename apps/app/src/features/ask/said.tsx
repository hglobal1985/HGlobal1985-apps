/**
 * 問 AI 聊天視窗裡的泡泡：大小、顏色、排法和聊天室一樣（chat/bubble.tsx）。
 * 自己問的在右邊；別人問的在左邊、上面寫名字；AI 回的旁邊一定有紅色的「AI」標籤和紅框，一看就知道不是本人。
 * 超過五行先收起來，按「全部」才展開——只有這個視窗這樣，一般的聊天不收（杜杜龍 2026-12-27）。
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, View, type HostInstance } from "react-native";
import { useLayout, useTheme } from "@kit/theme";
import { Button, Icon, Press, Spinner, Text, type Anchor } from "@kit/ui";
import type { AskBoard, AskFace, AskRow } from "@shared/asks.ts";
import { clockText } from "../chat/core.ts";
import { Face } from "../chat/face.tsx";
import type { ChatColors } from "../chat/look.ts";
import { AiFace } from "./ai-face.tsx";
import { useWaitSay } from "./answer.tsx";
import { useReading } from "./read-aloud";
import type { AskAt } from "./store.ts";
import { Tabbed } from "./sources.tsx";
import { Addon, SideKeys } from "./tools.tsx";

/** 幾行以上先收起來。 */
const LINES = 5;
const SIZE = 18;
const LEAD = 24;
type Colors = { colors: ChatColors };

/** 一段字；太長先收起來。show＝現在要打開（開始唸的時候，邊聽邊看）。 */
function Long({ text, ink, link, show }: { text: string; ink: string; link: string; show?: boolean }) {
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => void (show && setOpen(true)), [show]);
  const { fs, big } = useTheme();
  const [size, lead] = [fs(SIZE), fs(LEAD)];
  return (
    <>
      <View style={!open ? { maxHeight: lead * LINES, overflow: "hidden" } : undefined}>
        <Text
          fixed
          lines={!long || open ? undefined : big ? LINES - 2 : LINES}
          onLayout={(e) => !long && e.nativeEvent.layout.height > lead * LINES + 2 && setLong(true)}
          style={{ color: ink, fontSize: size, lineHeight: lead, ...({ overflowWrap: "anywhere" } as object) }}
        >
          {text}
        </Text>
      </View>
      {long ? (
        <Press label={open ? "收起" : "顯示全部"} aria-expanded={open} onPress={() => setOpen(!open)} hitSlop={8} style={{ alignSelf: "flex-start", minHeight: 30, flexDirection: "row", alignItems: "center", gap: 3 }}>
          <Text bold style={{ color: link, fontSize: 16 }}>
            {open ? "收起" : "全部"}
          </Text>
          <Icon name={open ? "chevron-up" : "chevron-down"} size={15} color={link} />
        </Press>
      ) : null}
    </>
  );
}
type RowProps = Colors & { /** 截圖時認這一則用的名字。 */ shot: string; mine?: boolean; face?: ReactNode; /** 泡泡上面那一行：誰說的。 */ who?: ReactNode; at: string; onMenu?: (at: Anchor) => void; children: ReactNode };
function Row({ shot, mine, face, who, at, onMenu, colors, children }: RowProps) {
  const { sz, big } = useTheme();
  const { desk } = useLayout();
  const box = useRef<HostInstance>(null);
  const menu = onMenu && (() => box.current?.measureInWindow((x, y, w, h) => onMenu({ x, y, w, h })));
  const calm = desk ? {} : { userSelect: "none", WebkitTouchCallout: "none" };
  return (
    <View
      {...({ dataSet: { shot }, onContextMenu: menu ? (e: { preventDefault: () => void }) => (e.preventDefault(), menu()) : undefined } as object)}
      style={[{ flexDirection: mine ? "row-reverse" : "row", alignItems: "flex-end", gap: 6, paddingHorizontal: 10, paddingTop: 12 }, calm as object]}
    >
      {mine ? null : <View style={{ width: sz(42), flexShrink: 0, alignSelf: "flex-start" }}>{face}</View>}
      <View style={{ flexShrink: 1, minWidth: 0, maxWidth: desk ? 560 : big ? "82%" : "72%", alignItems: mine ? "flex-end" : "flex-start", gap: 3 }}>
        {who}
        <Pressable
          ref={box}
          onLongPress={menu}
          delayLongPress={380}
          {...(Platform.OS === "web" ? ({ tabIndex: -1 } as object) : {})}
          style={{ maxWidth: "100%", borderRadius: 18, backgroundColor: mine ? colors.mine : colors.theirs, paddingHorizontal: 13, paddingVertical: 8, gap: 4 }}
        >
          {children}
        </Pressable>
      </View>
      <Side color={colors.side}>{clockText(at)}</Side>
    </View>
  );
}
function Side({ children, color }: { children: string; color: string }) {
  return <Text style={{ color, fontSize: 11, lineHeight: 15, flexShrink: 0 }}>{children}</Text>;
}
/** 一題有問和答兩則，截圖時各算一則。 */
export const shotKey = (id: string, part: "q" | "a"): string => `${id}:${part}`;
/** 問題：自己的在右邊；別人的在左邊，頭像點了到他的個人頁。 */
export function QuestionRow({ id, text, who, mine, at, colors, onMenu }: Colors & { id: string; text: string; who?: AskFace; mine: boolean; at: string; onMenu?: (at: Anchor) => void }) {
  return (
    <Row
      shot={shotKey(id, "q")}
      mine={mine}
      at={at}
      colors={colors}
      onMenu={onMenu}
      face={who ? <Face peer={{ id: who.id ?? "", name: who.name, avatar: who.avatar, badge: null }} size={36} href={who.id ? `/people/${who.id}` : undefined} /> : null}
      who={mine || !who ? null : <Text style={{ color: colors.side, fontSize: 13, lineHeight: 18 }}>{`${who.name} 問`}</Text>}
    >
      <Long text={text} ink={mine ? colors.mineText : colors.theirsText} link={mine ? colors.mineText : colors.link} />
    </Row>
  );
}
/** AI 專屬的標籤：紅底白字，後面寫「不是本人」（杜杜龍 2026-12-29：只拿掉「模擬某某，」，這四個字要留）。 */
function AiTag({ colors, fixed }: Colors & { fixed?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
      <View style={{ borderRadius: 6, paddingHorizontal: 8, paddingVertical: 1, backgroundColor: c.dangerFill }}>
        <Text bold style={{ color: c.textOnAccent, fontSize: 14, lineHeight: 20 }}>
          {fixed ? "固定回覆" : "AI 回答"}
        </Text>
      </View>
      <Text style={{ color: colors.side, fontSize: 13, lineHeight: 18 }}>{fixed ? "不是 AI，也不是本人" : "不是本人"}</Text>
    </View>
  );
}
type AiProps = Colors & { at: AskAt; face: AskFace | null };
export function AnswerRow({ at, row, board, face, colors, onAgain, onMenu, bare }: AiProps & { /** 正在選截圖範圍：大頭照下面那一排按鈕先收起來。 */ bare?: boolean; row: AskRow; board: AskBoard; onAgain?: () => void; onMenu?: (at: Anchor) => void }) {
  const { sp } = useTheme();
  const reading = useReading(row.id);
  const add = board.tools?.addon && at.kind === "person" ? (row.bank?.add ?? "") : "";
  return (
    <AiRow shot={shotKey(row.id, "a")} at={row.at} colors={colors} onMenu={onMenu} face={face} fixed={row.fixed} side={bare ? null : <SideKeys at={at} row={row} board={board} />}>
      {row.state === "failed" ? (
        <View style={{ gap: sp(8), paddingHorizontal: 13, paddingVertical: 10 }}>
          <Text tone="danger">{row.why}</Text>
          {onAgain ? <Button size="small" variant="secondary" icon="refresh" label="再問一次" onPress={onAgain} /> : null}
        </View>
      ) : (
        <Tabbed row={row} colors={colors} reading={reading}>
          <Long text={row.answer} ink={colors.theirsText} link={colors.link} show={reading} />
          {add ? <Addon name={at.name} add={add} /> : null}
          {row.cites.length || row.fixed ? null : <Text style={{ color: colors.hint, fontSize: 13 }}>沒有相關的原聲和課程</Text>}
        </Tabbed>
      )}
    </AiRow>
  );
}
/** AI 那一邊：大頭照在左、功能鈕直排在它下面；泡泡紅框貼著大頭照右邊，幾點放在下面。 */
function AiRow({ shot, face, fixed, at, onMenu, side, colors, children }: Colors & { shot: string; face: AskFace | null; fixed?: boolean; at: string; onMenu?: (at: Anchor) => void; side?: ReactNode; children: ReactNode }) {
  const { c, sp, sz } = useTheme();
  const { desk } = useLayout();
  const box = useRef<HostInstance>(null);
  const menu = onMenu && (() => box.current?.measureInWindow((x, y, w, h) => onMenu({ x, y, w, h })));
  const calm = desk ? {} : { userSelect: "none", WebkitTouchCallout: "none" };
  return (
    <View
      {...({ dataSet: { shot }, onContextMenu: menu ? (e: { preventDefault: () => void }) => (e.preventDefault(), menu()) : undefined } as object)}
      style={[{ flexDirection: "row", alignItems: "flex-start", gap: 6, paddingHorizontal: 10, paddingTop: 12 }, calm as object]}
    >
      <View style={{ width: sz(42), flexShrink: 0, gap: sp(8) }}>
        <AiFace face={face} size={36} />
        {side}
      </View>
      <View style={{ flex: 1, minWidth: 0, maxWidth: desk ? 560 : undefined, gap: 3 }}>
        <AiTag colors={colors} fixed={fixed} />
        <Pressable
          ref={box}
          onLongPress={menu}
          delayLongPress={380}
          {...(Platform.OS === "web" ? ({ tabIndex: -1 } as object) : {})}
          style={{ borderRadius: 18, borderWidth: 2, borderColor: c.dangerFill, backgroundColor: colors.theirs, overflow: "hidden" }}
        >
          {children}
        </Pressable>
        <Side color={colors.side}>{clockText(at)}</Side>
      </View>
    </View>
  );
}
/** 正在回答。 */
export function WaitRow({ id, at, face, colors, reads, since }: AiProps & { id: string; reads: number; since: number }) {
  const { sp } = useTheme();
  const say = useWaitSay(at, reads, since);
  return (
    <AiRow at={new Date(since).toISOString()} colors={colors} face={face} shot={shotKey(id, "a")}>
      <View aria-live="polite" style={{ flexDirection: "row", alignItems: "center", gap: sp(8), paddingHorizontal: 13, paddingVertical: 10 }}>
        <Spinner size={18} color={colors.theirsText} />
        <Text style={{ color: colors.theirsText, flexShrink: 1 }}>{say}</Text>
      </View>
    </AiRow>
  );
}
