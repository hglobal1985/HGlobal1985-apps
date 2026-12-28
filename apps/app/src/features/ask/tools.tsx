/**
 * AI 回答下面的那幾樣（後台「問 AI › 聊天室」可以一項一項關）：講師本人補充、看完整課程、聽回答、收藏、分享、
 * 次數怎麼算的、有沒有幫助。聊天視窗和課程頁的「AI」用同一份。
 */
import { useState } from "react";
import { View } from "react-native";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { askLogin, EditSheet, Field, flashText, Icon, type IconName, Press, shareIcon, shareLink, Text, useSheetDismiss } from "@kit/ui";
import { ASK_ADD_MAX, type AskBoard, type AskRow, askRoom } from "@shared/asks.ts";
import { canRead, readAloud, stopReading, useReading } from "./read-aloud";
import { type AskAt, addSay, askPath, keepRow, voteRow } from "./store.ts";

type Props = { at: AskAt; row: AskRow; board: Pick<AskBoard, "tools" | "own" | "face">; /** 就在這門課裡：不用再帶他去。 */ here?: string };
type Spec = { key: string; icon: IconName; label: string; say?: string; on?: boolean; off?: boolean; onPress: () => void };
/** 這一則回答可以按的幾顆（讚、朗讀、收藏、分享、補充），還有本人補充的話和編輯它的框。 */
function useTools({ at, row, board }: Props) {
  const { state } = useSession();
  const reading = useReading(row.id);
  const [edit, setEdit] = useState(false);
  const t = board.tools;
  const keys: Spec[] = [];
  if (!t || row.state !== "done") return { keys, add: "", sheet: null };
  const name = board.face?.name ?? "";
  const path = askPath(at);
  const bank = row.bank;
  const add = t.addon && at.kind === "person" ? (bank?.add ?? "") : "";
  const mine = (act: () => void) => () => (state === "member" ? act() : askLogin("登入以後就可以用", "收藏、按讚，都會記在你的帳號裡。"));
  const link = at.kind === "person" ? askRoom(at.id, true) : row.cites[0]?.path;
  if (!row.fixed) {
    if (t.vote && bank) keys.push({ key: "good", icon: bank.vote ? "ph-thumbs-up-fill" : "ph-thumbs-up", label: "讚", say: "這個回答有幫助", on: bank.vote === true, onPress: mine(() => void voteRow(path, row, bank.vote ? null : true)) });
    if (t.listen) keys.push({ key: "read", icon: reading ? "stop" : "volume-high-outline", label: reading ? "停止" : "朗讀", on: reading, off: !canRead(), onPress: () => (!canRead() ? flashText("這支手機不能唸出來", "plain") : reading ? stopReading() : readAloud(row.id, row.answer)) });
    if (t.keep) keys.push({ key: "keep", icon: row.kept ? "ph-bookmark-simple-fill" : "ph-bookmark-simple-bold", label: row.kept ? "已收藏" : "收藏", on: !!row.kept, onPress: mine(() => void keepRow(at, row)) });
    if (t.keep && link) keys.push({ key: "share", icon: shareIcon(), label: "分享", onPress: () => void shareLink({ title: row.question, url: link, text: `${row.question}\n\n${row.answer}\n\n（AI 整理的${name ? `，不是${name}本人回覆` : ""}）` }) });
    if (t.addon && at.kind === "person" && board.own && bank) keys.push({ key: "add", icon: "create-outline", label: add ? "改補充" : "補充", say: add ? "改補充" : "補充一句", onPress: () => setEdit(true) });
  }
  return { keys, add, sheet: edit && bank ? <AddSheet path={path} row={row} was={bank.add} onClose={() => setEdit(false)} /> : null };
}
/** 聊天視窗：放在大頭照正下方的那一直排（杜杜龍 2026-12-28）。 */
export function SideKeys(props: Props) {
  const { c, sz } = useTheme();
  const { keys, sheet } = useTools(props);
  return (
    <>
      {keys.map((k) => (
        <Press key={k.key} label={k.say ?? k.label} aria-pressed={k.on} aria-disabled={k.off} onPress={k.onPress} hitSlop={4} style={{ minHeight: sz(46), alignSelf: "stretch", alignItems: "center", justifyContent: "center", gap: 2, opacity: k.off ? 0.5 : 1 }}>
          <Icon name={k.icon} size={22} color={k.on ? c.accent : c.text} />
          <Text fixed lines={1} style={{ color: k.on ? c.accent : c.text, fontSize: 11, lineHeight: 14 }}>
            {k.label}
          </Text>
        </Press>
      ))}
      {sheet}
    </>
  );
}
/** 本人補充的話。 */
export function Addon({ name, add }: { name: string; add: string }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, padding: sp(12), gap: 2 }}>
      <Text variant="callout" bold tone="accent">
        {`${name}本人補充`}
      </Text>
      <Text>{add}</Text>
    </View>
  );
}
/** 課程頁「AI」那張卡下面的那幾樣。 */
export function AnswerTools(props: Props) {
  const { at, row, board, here } = props;
  const { c, sp } = useTheme();
  const close = useSheetDismiss();
  const { keys, add, sheet } = useTools(props);
  const t = board.tools;
  if (!t || row.state !== "done") return null;
  // 出處的第一筆就是講得最多的那一堂。
  const full = t.course && !row.fixed && at.kind !== "person" ? row.cites.find((x) => x.course !== here) : undefined;
  return (
    <View style={{ gap: sp(6), alignSelf: "stretch" }}>
      {add ? <Addon name={board.face?.name ?? ""} add={add} /> : null}
      {full ? (
        <Press label={`看完整課程：${full.title}`} squeeze="row" onPress={() => close(() => go(full.path))} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: 34 }} hitSlop={5}>
          <Icon name="play-circle-outline" size={22} color={c.accent} />
          <Text variant="callout" bold tone="accent" lines={2} style={{ flex: 1 }}>
            {`看完整課程：${full.title}`}
          </Text>
          <Icon name="chevron-forward" size={16} color={c.accent} />
        </Press>
      ) : null}
      {keys.length ? (
        <View style={{ flexDirection: "row", alignSelf: "stretch", gap: sp(6) }}>
          {keys.map(({ key, ...k }) => (
            <Key key={key} {...k} />
          ))}
        </View>
      ) : null}
      {row.note ? (
        <Text variant="caption" bold tone="muted">
          {row.note}
        </Text>
      ) : null}
      {sheet}
    </View>
  );
}
/** 圖示在上、小字在下，幾顆平分同一排（杜杜龍 2026-12-28）。 */
function Key({ icon, label, say, on, off, onPress }: Omit<Spec, "key">) {
  const { c, sp, sz } = useTheme();
  return (
    <Press label={say ?? label} aria-pressed={on} aria-disabled={off} onPress={onPress} hitSlop={4} style={{ minHeight: sz(46), flexGrow: 1, flexShrink: 1, minWidth: 0, justifyContent: "center", alignItems: "center", gap: sp(2), paddingHorizontal: sp(4), paddingVertical: sp(5), borderRadius: 14, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: c.surface, opacity: off ? 0.5 : 1 }}>
      <Icon name={icon} size={17} color={on ? c.accent : c.text} />
      <Text variant="caption" bold lines={1} tone={on ? "accent" : undefined}>
        {label}
      </Text>
    </Press>
  );
}
/** 講師本人補充：接在 AI 的回答下面，每個問到這一題的人都看得到。 */
function AddSheet({ path, row, was, onClose }: { path: string; row: AskRow; was: string; onClose: () => void }) {
  const [text, setText] = useState(was);
  return (
    <EditSheet title="補充一句" subtitle="接在 AI 的回答下面，問到這一題的人都看得到；清空就是拿掉" saveLabel="發布" dirty={text.trim() !== was} onSave={() => addSay(path, row, text.trim())} onClose={onClose}>
      <Field label={row.question} multiline rows={4} max={ASK_ADD_MAX} value={text} onChange={setText} autoFocus />
    </EditSheet>
  );
}
