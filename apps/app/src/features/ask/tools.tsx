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
export function AnswerTools({ at, row, board, here }: Props) {
  const { c, sp } = useTheme();
  const { state } = useSession();
  const close = useSheetDismiss();
  const reading = useReading(row.id);
  const [edit, setEdit] = useState(false);
  const t = board.tools;
  if (!t || row.state !== "done") return null;
  const name = board.face?.name ?? "";
  const path = askPath(at);
  const bank = row.bank;
  const add = t.addon && at.kind === "person" ? (bank?.add ?? "") : "";
  // 出處的第一筆就是講得最多的那一堂。
  const full = t.course && !row.fixed ? row.cites.find((x) => x.course !== here) : undefined;
  const mine = (act: () => void) => () => (state === "member" ? act() : askLogin("登入以後就可以用", "收藏、說有沒有幫助，都會記在你的帳號裡。"));
  const link = at.kind === "person" ? askRoom(at.id, true) : row.cites[0]?.path;
  return (
    <View style={{ gap: sp(6), alignSelf: "stretch" }}>
      {add ? (
        <View style={{ borderRadius: 12, borderWidth: 1, borderColor: c.gold, backgroundColor: c.surface, padding: sp(12), gap: 2 }}>
          <Text variant="callout" bold tone="accent">
            {`${name}本人補充`}
          </Text>
          <Text>{add}</Text>
        </View>
      ) : null}
      {full ? (
        <Press label={`看完整課程：${full.title}`} squeeze="row" onPress={() => close(() => go(full.path))} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: 34 }} hitSlop={5}>
          <Icon name="play-circle-outline" size={22} color={c.accent} />
          <Text variant="callout" bold tone="accent" lines={2} style={{ flex: 1 }}>
            {`看完整課程：${full.title}`}
          </Text>
          <Icon name="chevron-forward" size={16} color={c.accent} />
        </Press>
      ) : null}
      {row.fixed ? null : (
        <View style={{ flexDirection: "row", alignSelf: "stretch", gap: sp(6) }}>
          {t.listen ? <Key stack icon={reading ? "stop" : "volume-high-outline"} label={reading ? "停止" : "聽回答"} on={reading} off={!canRead()} onPress={() => (!canRead() ? flashText("這支手機不能唸出來", "plain") : reading ? stopReading() : readAloud(row.id, row.answer))} /> : null}
          {t.keep ? <Key stack icon={row.kept ? "heart" : "heart-outline"} label={row.kept ? "已收藏" : "收藏"} on={!!row.kept} onPress={mine(() => void keepRow(at, row))} /> : null}
          {t.keep && link ? <Key stack icon={shareIcon()} label="分享" onPress={() => void shareLink({ title: row.question, url: link, text: `${row.question}\n\n${row.answer}\n\n（AI 整理的${name ? `，不是${name}本人回覆` : ""}）` })} /> : null}
          {t.addon && at.kind === "person" && board.own && bank ? <Key stack icon="create-outline" label={add ? "改補充" : "補充一句"} onPress={() => setEdit(true)} /> : null}
        </View>
      )}
      {t.vote && bank && !row.fixed ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(8) }}>
          <Text variant="caption" tone="muted">
            這個回答有幫助嗎？
          </Text>
          {([["有", true], ["沒有", false]] as const).map(([label, good]) => (
            <Key key={label} label={label} say={`這個回答${label}幫助`} on={bank.vote === good} onPress={mine(() => void voteRow(path, row, bank.vote === good ? null : good))} />
          ))}
        </View>
      ) : null}
      {row.note ? (
        <Text variant="caption" bold tone="muted">
          {row.note}
        </Text>
      ) : null}
      {edit && bank ? <AddSheet path={path} row={row} was={bank.add} onClose={() => setEdit(false)} /> : null}
    </View>
  );
}
/** stack＝圖示在上、小字在下，幾顆平分同一排（杜杜龍 2026-12-28）。 */
function Key({ icon, label, say, on, off, stack, onPress }: { stack?: boolean; icon?: IconName; label: string; say?: string; on?: boolean; off?: boolean; onPress: () => void }) {
  const { c, sp, sz } = useTheme();
  return (
    <Press label={say ?? label} aria-pressed={on} aria-disabled={off} onPress={onPress} hitSlop={4} style={{ minHeight: sz(stack ? 46 : 38), flexDirection: stack ? "column" : "row", flexGrow: stack ? 1 : 0, flexShrink: 1, minWidth: 0, justifyContent: "center", alignItems: "center", gap: sp(stack ? 2 : 5), paddingHorizontal: sp(stack ? 4 : 12), paddingVertical: sp(stack ? 5 : 0), borderRadius: stack ? 14 : 19, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: c.surface, opacity: off ? 0.5 : 1 }}>
      {icon ? <Icon name={icon} size={17} color={on ? c.accent : c.text} /> : null}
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
