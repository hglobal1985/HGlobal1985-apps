import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardOpen, useKeyboardOwner } from "@/lib/keyboard";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import type { CourseComment } from "@/api/client";
import { MemberAvatar } from "@/features/avatar/member-avatar";
import { centerTitle } from "@/features/format";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { afterSheetClose } from "@/lib/sheet-back";
import { useSession } from "@/state/session";
import { Button } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { SheetRow } from "@/ui/sheet-row";
import { Avatar, Body, CommentAvatar, LikeAct, PinRow, SortTabs, type Sort, ago, atText, useMentionHints } from "./comment-board";

/**
 * 短影音的留言面板（杜杜龍 2026-12-22 第 25 項，照 IG 截圖）：深色底、每則「頭像＋名字・中心・時間／內容／回覆」右邊直排愛心＋數字；
 * 回覆縮排在下（先顯示一則，其餘「查看其他 N 則回覆」）；編輯／刪除／檢舉在右上「⋯」或長按；@名字 藍紫色；
 * 沒有留言＝中間「尚無留言／開始對話。」；最下面固定一列常用 emoji（點了插入游標處）＋自己的頭像＋圓角輸入框（送出鈕在框內右側，有字才出現）。
 * 頭像一律用留言板同一個「大頭照＋獎銜徽章重疊」（CommentAvatar）。資料、權限、送出邏輯都在 comment-board.tsx（同一份）。
 */
export const IG = { bg: "#1F2125", line: "#2E3136", text: "#F5F5F5", muted: "#A8A8A8", field: "#2A2D32", mention: "#A3A0FF" };
const EMOJIS = ["❤️", "🙌", "🔥", "👏", "😢", "😍", "😮", "😂"];

type Thread = { top: CourseComment; replies: CourseComment[] };
type Props = {
  threads: Thread[];
  loaded: boolean;
  error: string | null;
  readOnly: boolean;
  guest: boolean;
  guestName: string;
  setGuestName: (v: string) => void;
  text: string;
  setText: (v: string) => void;
  reply: { to: CourseComment; text: string } | null;
  setReply: (r: { to: CourseComment; text: string } | null) => void;
  busy: boolean;
  base: string;
  focusId?: string;
  target?: string;
  onAtTop?: (top: boolean) => void;
  onSend: () => Promise<void>;
  onReply: (cm: CourseComment) => void;
  onEdit: (cm: CourseComment) => void;
  onDelete: (cm: CourseComment) => void;
  onMore?: (cm: CourseComment) => void;
  onPin: (cm: CourseComment) => void;
  onJump: (lessonId: string, sec?: number) => void;
  sort: Sort;
  setSort: (s: Sort) => void;
  /** 只看一筆教材（短影音）：每則不必重複寫教材名稱，只顯示時間點。 */
  oneLesson: boolean;
};

/** IG 的時間寫法：剛剛、N分鐘、N小時、N天、N週，更早＝月/日。 */
function short(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "剛剛";
  if (min < 60) return `${min}分鐘`;
  if (min < 24 * 60) return `${Math.floor(min / 60)}小時`;
  const d = Math.floor(min / 1440);
  if (d < 7) return `${d}天`;
  if (d < 35) return `${Math.floor(d / 7)}週`;
  return ago(iso);
}

export function IgBoard(p: Props) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<CourseComment | null>(null);
  const [sel, setSel] = useState<{ start: number; end: number } | null>(null);
  const { member } = useSession();
  const insets = useSafeAreaInsets();
  // 鍵盤上方那一列由這個面板自己負責（輸入列本來就貼在鍵盤正上方）：全站的「⌄ 收起鍵盤」浮動鈕不要出現，不然會蓋住輸入列與送出鈕（杜杜龍 2026-12-22 回報）。
  useKeyboardOwner(p.readOnly ? null : { inline: true });
  const kb = useKeyboardOpen();
  // emoji 列：8 個依寬度平均分配，一定放進同一列（不吃至尊模式的字體放大）。
  const winW = useWindowDimensions().width;
  const emojiSize = Math.max(18, Math.min(26, Math.floor(((winW - 20) / 8) * 0.62)));
  const value = p.reply ? p.reply.text : p.text;
  const setValue = (v: string) => (p.reply ? p.setReply({ ...p.reply, text: v }) : p.setText(v));
  const insert = (e: string) => {
    const at = sel && sel.end <= value.length ? sel : { start: value.length, end: value.length };
    setValue(value.slice(0, at.start) + e + value.slice(at.end));
    setSel({ start: at.start + e.length, end: at.start + e.length });
  };
  const q = /[@＠]([^\s@＠]{0,20})$/.exec(value)?.[1] ?? null;
  const hints = useMentionHints(q);
  const hasMenu = (cm: CourseComment) => !!cm.canPin || !!cm.canEdit || !!cm.canDelete || (!!p.onMore && !cm.mine);
  const fromMenu = (fn: () => void) => {
    setMenu(null);
    afterSheetClose(fn);
  };
  const row = (cm: CourseComment, isReply: boolean) => {
    const center = cm.authorCenter ? centerTitle(cm.authorCenter) : "";
    const link = !isReply && !!cm.lessonId && (cm.atSec != null || (!p.oneLesson && !!cm.lessonTitle));
    return (
      <Pressable key={cm.id} nativeID={`cm-${cm.id}`} onLongPress={!p.readOnly && hasMenu(cm) ? () => setMenu(cm) : undefined} delayLongPress={450} style={[s.row, isReply && s.replyRow, p.focusId === cm.id && s.focus]}>
        <View style={{ paddingTop: 4 }}>
          <CommentAvatar cm={cm} small={isReply} size={isReply ? 30 : 38} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text numberOfLines={1} style={[s.name, { flexShrink: 1 }]}>
              {`${cm.authorName}${cm.guest ? "（訪客）" : ""}`}
            </Text>
            {center ? (
              <Text numberOfLines={1} style={[s.meta, { flexShrink: 2 }]}>
                {center}
              </Text>
            ) : null}
            <Text numberOfLines={1} style={[s.meta, { flexShrink: 0 }]}>{`${short(cm.createdAt)}${cm.editedAt ? "・已編輯" : ""}`}</Text>
            {!p.readOnly && hasMenu(cm) ? (
              <Pressable accessibilityRole="button" accessibilityLabel="更多（置頂、編輯、刪除、檢舉）" hitSlop={10} onPress={() => setMenu(cm)} style={{ marginLeft: "auto", paddingHorizontal: 2 }}>
                <Ionicons name="ellipsis-horizontal" size={16} color={IG.muted} />
              </Pressable>
            ) : null}
          </View>
          {cm.pinned || cm.bySharer || link ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              {cm.pinned ? <Text style={s.tag}>置頂</Text> : null}
              {cm.bySharer ? <Text style={s.tag}>分享者</Text> : null}
              {link ? (
                <Pressable accessibilityRole="link" accessibilityLabel={`看影片${cm.atSec != null ? `，從 ${atText(cm.atSec)} 開始` : ""}`} onPress={() => p.onJump(cm.lessonId!, cm.atSec)} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 }}>
                  <Ionicons name="play-circle" size={13} color={IG.muted} />
                  <Text numberOfLines={1} style={[s.meta, { flexShrink: 1 }]}>
                    {[p.oneLesson ? "" : cm.lessonTitle, cm.atSec != null ? atText(cm.atSec) : ""].filter(Boolean).join(" ")}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          <Body cm={cm} style={s.body} mentionColor={IG.mention} />
          {p.readOnly ? null : (
            <Pressable accessibilityRole="button" accessibilityLabel={`回覆 ${cm.authorName}`} onPress={() => p.onReply(cm)} hitSlop={6} style={{ alignSelf: "flex-start", paddingVertical: 2 }}>
              <Text style={s.replyBtn}>回覆</Text>
            </Pressable>
          )}
        </View>
        {cm.hidden ? null : <LikeAct cm={cm} base={p.base} ig />}
      </Pressable>
    );
  };
  const placeholder = p.reply ? `回覆 ${p.reply.to.authorName}…` : p.loaded && !p.threads.length && p.target ? `新增對 ${p.target} 的留言…` : "加入對話……";
  return (
    <View style={{ flex: 1, backgroundColor: IG.bg }}>
      {p.loaded && !p.threads.length ? (
        <View style={s.empty}>
          <Text style={s.emptyTitle}>尚無留言</Text>
          <Text style={s.emptySub}>開始對話。</Text>
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 8, gap: 16 }} keyboardShouldPersistTaps="handled" scrollEventThrottle={16} onScroll={(e) => p.onAtTop?.(e.nativeEvent.contentOffset.y <= 1)}>
          {p.error ? <Text style={[s.meta, { textAlign: "center" }]}>{p.error}</Text> : null}
          {!p.loaded && !p.error ? <Text style={[s.meta, { textAlign: "center", paddingVertical: 24 }]}>讀取中…</Text> : null}
          {p.threads.length > 1 ? (
            <View style={{ alignItems: "flex-end" }}>
              <SortTabs sort={p.sort} setSort={p.setSort} color={IG.text} muted={IG.muted} />
            </View>
          ) : null}
          {p.threads.map(({ top, replies }) => {
            const all = open.has(top.id) || replies.some((r) => r.id === p.focusId);
            const shown = all ? replies : replies.slice(0, 1);
            return (
              <View key={top.id} style={{ gap: 12 }}>
                {row(top, false)}
                {shown.map((r) => row(r, true))}
                {replies.length > shown.length ? (
                  <Pressable accessibilityRole="button" onPress={() => setOpen((x) => new Set(x).add(top.id))} hitSlop={6} style={s.moreReplies}>
                    <View style={s.moreLine} />
                    <Text style={s.replyBtn}>{`查看其他 ${replies.length - shown.length} 則回覆`}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      )}
      {p.readOnly ? null : (
        <View style={[s.foot, { paddingBottom: 8 + (kb ? 0 : insets.bottom) }]}>
          {hints.length ? (
            <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 12 }}>
              {hints.map((n) => (
                <Pressable key={n} accessibilityRole="button" accessibilityLabel={`標記 ${n}`} onPress={() => setValue(value.replace(/[@＠][^\s@＠]{0,20}$/, `@${n} `))} style={s.hint}>
                  <Text style={{ color: IG.mention, fontWeight: "700", fontSize: 14 }}>{`＠${n}`}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          {p.reply ? (
            <View style={s.replyBar}>
              <Text numberOfLines={1} style={[s.meta, { flex: 1 }]}>{`正在回覆 ${p.reply.to.authorName}`}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="取消回覆" hitSlop={10} onPress={() => p.setReply(null)}>
                <Ionicons name="close" size={18} color={IG.muted} />
              </Pressable>
            </View>
          ) : null}
          {p.guest ? <TextInput {...NO_AUTOFILL} value={p.guestName} onChangeText={p.setGuestName} placeholder="你的稱呼（選填，不填＝訪客）" placeholderTextColor={IG.muted} accessibilityLabel="你的稱呼（選填）" maxLength={20} style={s.guest} /> : null}
          <View style={s.emojis}>
            {EMOJIS.map((e) => (
              <Pressable key={e} accessibilityRole="button" accessibilityLabel={`插入 ${e}`} onPress={() => insert(e)} hitSlop={4} style={s.emoji}>
                <Text {...({ dataSet: { uiOnly: "" } } as object)} style={{ fontSize: emojiSize, lineHeight: Math.round(emojiSize * 1.25) }}>
                  {e}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={s.inputRow}>
            {member ? (
              <MemberAvatar sub={member.sub} size={36} name={member.name ?? ""} fallback={<Avatar name={member.name ?? "我"} size={36} />} />
            ) : (
              <View style={s.meIcon}>
                <Ionicons name="person" size={18} color={IG.muted} />
              </View>
            )}
            <View style={s.field}>
              <TextInput {...NO_AUTOFILL} value={value} onChangeText={setValue} onSelectionChange={(e) => setSel(e.nativeEvent.selection)} placeholder={placeholder} placeholderTextColor={IG.muted} accessibilityLabel={placeholder} multiline numberOfLines={1} maxLength={500} style={s.input} />
              {value.trim() ? (
                <Pressable accessibilityRole="button" accessibilityLabel="送出留言" disabled={p.busy} onPress={() => void p.onSend().then(() => setSel(null))} hitSlop={6} style={[s.send, p.busy && { opacity: 0.5 }]}>
                  <Ionicons name="arrow-up" size={18} color="#fff" />
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>
      )}
      {menu ? (
        <BottomSheet onClose={() => setMenu(null)}>
          {menu.canPin ? <PinRow cm={menu} onPress={() => fromMenu(() => p.onPin(menu))} /> : null}
          {menu.canEdit ? <SheetRow chevron={false} leading={<Ionicons name="create-outline" size={22} />} title="編輯留言" onPress={() => fromMenu(() => p.onEdit(menu))} /> : null}
          {menu.canDelete ? <SheetRow chevron={false} leading={<Ionicons name="trash-outline" size={22} color="#D33" />} title="刪除留言" onPress={() => fromMenu(() => p.onDelete(menu))} /> : null}
          {p.onMore && !menu.mine ? <SheetRow chevron={false} leading={<Ionicons name="flag-outline" size={22} />} title="檢舉或封鎖" onPress={() => fromMenu(() => p.onMore!(menu))} /> : null}
          <Button variant="cancel" label="關閉" onPress={() => setMenu(null)} fullWidth />
        </BottomSheet>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  replyRow: { marginLeft: 48 },
  focus: { backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 10 },
  name: { color: IG.text, fontSize: 14, lineHeight: 18, fontWeight: "700" },
  meta: { color: IG.muted, fontSize: 12, lineHeight: 16 },
  body: { color: IG.text, fontSize: 15, lineHeight: 21, fontWeight: "400" },
  tag: { color: IG.text, fontSize: 11, lineHeight: 16, fontWeight: "700", paddingHorizontal: 6, borderRadius: 8, backgroundColor: "#3A3D42", overflow: "hidden" },
  replyBtn: { color: IG.muted, fontSize: 13, lineHeight: 17, fontWeight: "700" },
  moreReplies: { marginLeft: 48, flexDirection: "row", alignItems: "center", gap: 8 },
  moreLine: { width: 24, height: 1, backgroundColor: IG.muted },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 40 },
  emptyTitle: { color: IG.text, fontSize: 24, lineHeight: 30, fontWeight: "800" },
  emptySub: { color: IG.muted, fontSize: 14, lineHeight: 18 },
  foot: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: IG.line, paddingTop: 6, paddingBottom: 8, gap: 6, backgroundColor: IG.bg },
  replyBar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14 },
  guest: { marginHorizontal: 12, height: 34, borderRadius: 17, paddingHorizontal: 14, backgroundColor: IG.field, color: IG.text, fontSize: 14 },
  emojis: { flexDirection: "row", paddingHorizontal: 10 },
  emoji: { flex: 1, minWidth: 0, height: 40, alignItems: "center", justifyContent: "center" },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12 },
  meIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: IG.field, alignItems: "center", justifyContent: "center" },
  field: { flex: 1, flexDirection: "row", alignItems: "center", minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: "#3A3D42", paddingLeft: 16, paddingRight: 6 },
  input: { flex: 1, color: IG.text, fontSize: 15, lineHeight: 20, paddingVertical: 10, maxHeight: 100 },
  send: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#0C603C", alignItems: "center", justifyContent: "center" },
  hint: { height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: IG.mention, justifyContent: "center" },
});
