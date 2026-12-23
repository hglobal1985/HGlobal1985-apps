import { MemberAvatar } from "@/features/avatar/member-avatar";
import { useFeature } from "@/lib/app-mode";
import { useKeyboardOwner } from "@/lib/keyboard";
import { KeyboardDismissButton } from "@/ui/keyboard-bar";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { api, type CourseComment } from "@/api/client";
import { centerTitle } from "@/features/format";
import { confirmAsk } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { afterSheetClose } from "@/lib/sheet-back";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space, type as typo } from "@/theme/tokens";
import { AppText, Button, NoticeBox, Pill, Section, SheetRow } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { StaticRankBadge, capOverlayBadgeWidth } from "@/features/rank-badge";
import { AskChip, useAskChip } from "@/ui/ask-chip";
import { engine } from "@/features/player/engine";
import { usePlayer } from "@/features/player/use-player";
import { useRegisterJump } from "@/lib/fab-registry";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { scrollToVisible } from "@/lib/scroll-visible";
import { IgBoard } from "./comment-board-ig";

/**
 * 課程留言板（杜杜龍 2026-12-10 全面升級）：
 *  - 緊密排版：每則一列「頭像＋名字＋獎銜・中心」，下面是內容、時間與小字操作（回覆／編輯／刪除／⋯更多）。
 *  - 回覆：只有一層；回覆掛在主留言底下（舊的在上），主留言新的在上。回覆「回覆」時自動帶入 @對方名字。
 *  - @ 標記：輸入 @ 會跳出資料庫裡的分享者名字可以點選；被標記且已綁定會員的分享者會收到通知（後端 core/comments.ts）。
 *  - 編輯：只有本人；刪除：本人、這門課主辦中心的中心卡管理員、超級管理員（後端給 canEdit／canDelete）。
 *  - 檢舉、封鎖（商店規範）放在「⋯」選單；刪除＝本人與管理員共用文字列的「刪除」（杜杜龍 2026-12-10 拿掉「隱藏」與管理員專屬鈕）。
 *  - 頭像正下方：留言者獎銜的獎章（中央提供的圖）。
 * 課程頁只列最新 5 串，其餘按「看全部留言」到完整留言頁（full）；通知連結 /comments/課程?focus=留言 會把那一則標亮並捲到畫面中間。
 * 附上影片（杜杜龍 2026-12-10）：留言當下這門課有影片正在播放（或播到一半暫停），送出時自動一起存那一堂（輸入框下方不顯示「附上影片」字樣，杜杜龍 2026-12-10）；
 * 留言的「X 分鐘前」上面用同樣大小的小字顯示那一堂，點名稱旁邊冒出「看影片」小膠囊（共用模組 ui/ask-chip.tsx，和「認識他」同一個），按了才跳到那一堂並用金框高光（share-mark.tsx）。
 * 以教材為單位（杜杜龍 2026-12-23，docs/rules/comments.md）：lessonId 有給（短影音）＝只看、只留那一筆教材的留言；沒給（課程頁）＝這門課所有教材的留言，每一則標出是哪一筆，
 * 沒在看任何教材時留的標「整門課程」；留言會記住開始打字時播到第幾秒，點了從那一秒播。可以依「最新／最多讚」排序、可以置頂（這筆教材的分享者與管理員）、分享者本人的留言標「分享者」。
 * 留言者是分享者（sharer_links 綁定，杜杜龍 2026-12-10）：點名字冒出「認識他」小膠囊，按了到那位分享者的個人頁；名字旁小字＝獎銜・中心。
 * 訪客（杜杜龍 2026-12-10「全站頁面的留言板全開放，訪客也可以留言，不需審查」）：沒登入也看得到、可以留言與回覆，稱呼選填（記在這台裝置，不填＝「訪客」），
 * 名字後面標「（訪客）」；自己的留言可以編輯、刪除（靠 api/client.ts 的訪客編號認人）；檢舉、封鎖要登入，所以訪客不顯示「⋯」。
 * 至尊模式不顯示（lib/app-mode.tsx）。
 */
type Props = {
  courseId: string;
  full?: boolean;
  focusId?: string;
  /** 留言總數（課程頁封面的留言數標籤用）。 */
  onCount?: (n: number) => void;
  /** 只看這一筆教材的留言（短影音的留言面板）。 */
  lessonId?: string;
  /** 課程頁目前播放（或暫停）的那一堂；不給就看全站播放器是不是正在播這門課。at＝現在播到影片的第幾秒（影片原始秒數）；不給就問全站播放器。 */
  playing?: { id: string; title: string; at?: () => number | null } | null;
  /** 課程頁：同一頁跳到那一堂（展開區塊、捲過去、金框高光）。不給（完整留言頁）＝打開課程頁並標記那一堂。 */
  onJump?: (lessonId: string, sec?: number) => void;
  /** 只處理「從留言的時間點開始播」，其他照沒給 onJump 的做法（至尊模式課程頁）。 */
  onTime?: (lessonId: string, sec: number) => void;
  /**
   * 別的留言板（杜杜龍 2026-12-12：Line儲存櫃檔案頁）：list＝列出／新增留言的網址，base＝單則留言（編輯、刪除、按讚）的網址前綴，
   * note＝輸入框下面的小字（「你的留言會通知上傳者 ○○○」）。給了就一次列出全部、不附上影片、沒有檢舉／封鎖（主人自己就能刪）。
   */
  board?: { list: string; base: string; note?: string; modNote?: string };
  /** 只能看（杜杜龍 2026-12-21：Line雲端頻道的留言上拉面板）：不顯示輸入框、回覆、編輯、刪除、⋯，其他（列表、讚）照舊。 */
  readOnly?: boolean;
  /**
   * 外觀（杜杜龍 2026-12-22 第 25 項）：ig＝短影音的留言面板（深色、IG 樣式：右邊直排愛心、回覆收合、常用 emoji、底部固定輸入列）。
   * 資料、權限、送出／編輯／刪除／檢舉的邏輯和一般留言板同一份，只換畫面（comment-board-ig.tsx）。
   */
  variant?: "ig";
  /** ig 外觀：沒有留言時輸入框寫「新增對 XXX 的留言…」。 */
  target?: string;
  /** ig 外觀：留言清單是不是捲在最頂端（面板用來判斷「再往下拉＝收起」）。 */
  onAtTop?: (top: boolean) => void;
};

/** 留言板在頁面上的位置標記：課程頁封面的留言數標籤按下去捲到這裡。 */
export const COMMENTS_ANCHOR = "course-comments";

/** 捲到留言板（網頁）。 */
/** 留言頭像和頻道版主名片的頭像一樣大（杜杜龍 2026-12-21；版主名片 person-card.tsx 的 av＝40），回覆也一樣。 */
const COMMENT_AVATAR = 40;

export function scrollToComments(): void {
  scrollToVisible(COMMENTS_ANCHOR);
}

export function CommentBoard(props: Props) {
  return !useFeature("comments") ? null : <CommentBoardInner {...props} />;
}

/** 課程頁先列幾串（主留言＋它的回覆）。 */
const PREVIEW = 5;
const INPUT_MIN = 44;

type Thread = { top: CourseComment; replies: CourseComment[] };

function CommentBoardInner({ courseId, lessonId, full = false, focusId, onCount, playing, onJump, onTime, board, readOnly, variant, target, onAtTop }: Props) {
  const listPath = board?.list ?? `/courses/${courseId}/comments${lessonId ? `?lesson=${encodeURIComponent(lessonId)}` : ""}`;
  // 編輯、置頂之後伺服器回傳「畫面正在看的這一份」清單。
  const scope = board ? "" : `?course=${encodeURIComponent(courseId)}${lessonId ? `&lesson=${encodeURIComponent(lessonId)}` : ""}`;
  const base = board?.base ?? "/comments";
  // 右下角浮動鈕組多一顆「留言」（杜杜龍 2026-12-10）：在回到頁首／往下鈕正上方、樣式一樣，按了跳到這個留言板。完整留言頁不需要。
  useRegisterJump(full || readOnly || variant ? null : { key: `comments-${courseId}`, label: "跳到留言板", icon: "chatbubble-ellipses-outline", onPress: scrollToComments, anchorId: COMMENTS_ANCHOR });
  const { c } = useTheme();
  const { member } = useSession();
  const { data, error, reload } = useApi<CourseComment[]>(listPath);
  // 留言、編輯後伺服器直接回傳最新清單，先用它（重新整理後以重新讀到的為準）。
  const [fresh, setFresh] = useState<CourseComment[] | null>(null);
  useEffect(() => setFresh(null), [data]);
  const list = fresh ?? data;
  const [text, setText] = useState("");
  const [reply, setReply] = useState<{ to: CourseComment; text: string } | null>(null);
  const [sort, setSort] = useState<Sort>("new");
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState<CourseComment | null>(null);
  const [edit, setEdit] = useState<{ cm: CourseComment; text: string } | null>(null);
  // 附上的影片：這門課正在播放或暫停的那一堂（播放器關掉就沒有）；不提供移除（杜杜龍 2026-12-10）。
  const track = usePlayer().track;
  const attach = board ? null : playing !== undefined ? playing : track && track.courseId === courseId ? { id: track.lessonId, title: track.title } : null;
  // 訪客的稱呼：選填，記在這台裝置，下次不用再打。
  const [guestName, setGuestName] = useGuestName(!member);
  // 留言的時間點＝「開始打字」的那一刻（打字時影片還在播，送出時已經過了一段）；清空重打重新算。
  const stamp = useRef<{ id: string; at: number | null } | null>(null);
  const nowAt = (): number | null => {
    if (!attach) return null;
    if (playing?.at) return playing.at();
    const sn = engine.getSnapshot();
    return sn.track?.lessonId === attach.id && !sn.segmentEnded ? sn.position : null;
  };
  useEffect(() => {
    stamp.current = text && attach ? { id: attach.id, at: nowAt() } : null;
  }, [!text]); // eslint-disable-line react-hooks/exhaustive-deps
  // 有時間點＝從那一秒開始播；沒有＝帶到清單上那一列（金框）。
  const jump = (id: string, sec?: number) => {
    if (sec != null && onTime) return onTime(id, sec);
    if (onJump) return onJump(id, sec);
    router.push({ pathname: "/course/[id]", params: { id: courseId, ...(sec != null ? { lesson: id, at: String(sec) } : { mark: id }) } });
  };

  const threads = useMemo<Thread[]>(() => {
    const all = list ?? [];
    const ids = new Set(all.map((x) => x.id));
    const kids = new Map<string, CourseComment[]>();
    for (const x of all) if (x.parentId && ids.has(x.parentId)) kids.set(x.parentId, [...(kids.get(x.parentId) ?? []), x]);
    for (const arr of kids.values()) arr.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return all
      .filter((x) => !x.parentId)
      // 置頂的永遠在最前面；其餘照選的順序（讚一樣多＝新的在前）。
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (sort === "top" ? (b.likes ?? 0) - (a.likes ?? 0) : 0) || b.createdAt.localeCompare(a.createdAt))
      .map((top) => ({ top, replies: kids.get(top.id) ?? [] }));
  }, [list, sort]);
  const count = threads.reduce((n, t) => n + 1 + t.replies.length, 0);
  useEffect(() => {
    if (list) onCount?.(count);
  }, [count, !!list]); // eslint-disable-line react-hooks/exhaustive-deps

  // 從通知進來（完整留言頁）：那一則捲到畫面中間。
  const scrolled = useRef(false);
  useEffect(() => {
    if (!(full || board) || !focusId || !list || scrolled.current || Platform.OS !== "web" || typeof document === "undefined") return;
    scrolled.current = true;
    setTimeout(() => document.getElementById(`cm-${focusId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (body: string, parentId?: string): Promise<boolean> => {
    if (!body.trim()) return false;
    setBusy(true);
    try {
      setFresh(await api<CourseComment[]>("POST", listPath, { body, ...(parentId ? { parentId } : {}), ...(attach && !parentId ? { lessonId: attach.id, at: stamp.current?.id === attach.id ? stamp.current.at : nowAt() } : {}), ...(member ? {} : { guestName }) }));
      return true;
    } catch (e) {
      flashText((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const act = async (fn: () => Promise<unknown>, done?: string): Promise<boolean> => {
    setBusy(true);
    try {
      await fn();
      if (done) flashText(done);
      return true;
    } catch (e) {
      flashText((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const refetch = () => {
    setFresh(null);
    reload();
  };

  // 打到一半的留言或回覆：按上一頁、返回手勢、切頁時先問「送出／放棄／繼續編輯」（CLAUDE.md「上一頁一律要攔」）。
  const dirty = !!text.trim() || !!reply?.text.trim();
  const saveDrafts = async () => {
    if (text.trim()) {
      if (!(await send(text))) return false;
      setText("");
    }
    if (reply?.text.trim()) {
      if (!(await send(reply.text, reply.to.id))) return false;
      setReply(null);
    }
    return true;
  };
  useUnsavedPrompt({ dirty, save: saveDrafts, discard: () => (setText(""), setReply(null)) });

  const startReply = async (cm: CourseComment) => {
    if (reply?.text.trim() && reply.to.id !== cm.id && !(await confirmAsk("放棄目前的回覆？", "你打到一半的回覆還沒送出。", "放棄"))) return;
    // 回覆「回覆」：帶入 @對方名字，大家才看得出是在回誰（回覆一律掛在同一則主留言底下）。
    setReply({ to: cm, text: cm.parentId ? `@${cm.authorName} ` : "" });
  };
  const remove = async (cm: CourseComment) => {
    const hasReplies = !cm.parentId && (list ?? []).some((x) => x.parentId === cm.id);
    const tail = hasReplies ? "底下的回覆也會一起刪除。" : "刪除後無法復原。";
    const msg = cm.mine ? tail : `這是「${cm.authorName}」的留言；${board?.modNote ?? "你是這門課主辦中心的管理員"}，可以刪除。${tail}`;
    // danger-ok: 刪除一則留言是一般動作（和以前一樣按確定即可），不是重設金鑰、刪帳號那類高度危險動作
    if (!(await confirmAsk("刪除這則留言？", msg, "刪除"))) return;
    if (await act(() => api("DELETE", `${base}/${cm.id}`), "已刪除留言")) setFresh((list ?? []).filter((x) => x.id !== cm.id && x.parentId !== cm.id));
  };
  const saveEdit = async () => {
    if (!edit || !edit.text.trim()) return;
    setBusy(true);
    try {
      setFresh(await api<CourseComment[]>("PATCH", `${base}/${edit.cm.id}${scope}`, { body: edit.text }));
      setEdit(null);
      flashText("已更新留言");
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const pin = (cm: CourseComment) => act(async () => setFresh(await api<CourseComment[]>("POST", `/comments/${cm.id}/pin${scope}`, { on: !cm.pinned })), cm.pinned ? "已取消置頂" : "已置頂");
  /** 「⋯」選單裡的動作：先收起選單再做（確認面板不要疊在選單上）。 */
  const fromMore = (fn: () => void) => {
    setMore(null);
    afterSheetClose(fn);
  };

  const goFull = () => router.push({ pathname: "/comments/[courseId]", params: { courseId, ...(lessonId ? { lesson: lessonId } : {}) } });
  const shown = full || board ? threads : threads.slice(0, PREVIEW);
  const row = (cm: CourseComment, isReply: boolean) => (
    <CommentRow
      key={cm.id}
      cm={cm}
      isReply={isReply}
      focus={focusId === cm.id}
      onReply={readOnly ? undefined : () => void startReply(cm)}
      onEdit={!readOnly && cm.canEdit ? () => setEdit({ cm, text: cm.body }) : undefined}
      onDelete={!readOnly && cm.canDelete ? () => void remove(cm) : undefined} // 本人與管理員共用同一個「刪除」鈕（杜杜龍 2026-12-10 取消管理員專屬鈕）
      onMore={!readOnly && member && !board && (!cm.mine || cm.canPin) ? () => setMore(cm) : undefined}
      source={board ? "none" : lessonId ? "time" : "full"}
      likeBase={base}
      onJump={jump}
    />
  );

  const sheets = (
    <>
      {more ? (
        <BottomSheet onClose={() => setMore(null)}>
          <AppText variant="headline">{`${more.authorName} 的留言`}</AppText>
          {more.canPin ? <PinRow cm={more} color={c.text} onPress={() => fromMore(() => void pin(more))} /> : null}
          {!more.mine ? (
            <>
              <SheetRow
                chevron={false}
                leading={<Ionicons name="flag-outline" size={22} color={c.text} />}
                title="檢舉這則留言"
                subtitle="管理員會收到通知並處理"
                onPress={() => fromMore(() => void (async () => (await confirmAsk("請確認", "檢舉這則留言？管理員會收到通知並處理。")) && (await act(() => api("POST", `/comments/${more.id}/report`, {}), "已送出檢舉，謝謝你。")))())}
              />
              <SheetRow
                chevron={false}
                leading={<Ionicons name="ban-outline" size={22} color={c.text} />}
                title="封鎖此人"
                subtitle="之後不再看到他的留言"
                onPress={() => fromMore(() => void (async () => (await confirmAsk("請確認", `封鎖後你將不再看到「${more.authorName}」的留言。`)) && (await act(() => api("POST", `/comments/${more.id}/block`), "已封鎖。")) && refetch())())}
              />
            </>
          ) : null}
          {/* 所有上拉選單一致：底部固定「關閉」鈕（杜杜龍 2026-12-06）。 */}
          <Button variant="cancel" label="關閉" onPress={() => setMore(null)} fullWidth />
        </BottomSheet>
      ) : null}
      {edit ? (
        <EditSheet title="編輯留言" onClose={() => setEdit(null)} onSave={() => void saveEdit()} dirty={edit.text.trim() !== edit.cm.body.trim()} busy={busy}>
          <Composer autoFocus noSend known={edit.cm.mentions} value={edit.text} onChange={(t) => setEdit({ ...edit, text: t })} busy={busy} placeholder="留言內容（輸入 @ 可標記分享者）" />
        </EditSheet>
      ) : null}
    </>
  );
  if (variant === "ig")
    return (
      <>
        <IgBoard
          threads={threads}
          loaded={!!list}
          error={error && !list ? error : null}
          readOnly={!!readOnly}
          guest={!member}
          guestName={guestName}
          setGuestName={setGuestName}
          text={text}
          setText={setText}
          reply={reply}
          setReply={setReply}
          busy={busy}
          base={base}
          focusId={focusId}
          target={target}
          onAtTop={onAtTop}
          onSend={async () => {
            if (reply) return void ((await send(reply.text, reply.to.id)) && setReply(null));
            if (await send(text)) setText("");
          }}
          onReply={(cm) => void startReply(cm)}
          onEdit={(cm) => setEdit({ cm, text: cm.body })}
          onDelete={(cm) => void remove(cm)}
          onMore={member && !board ? (cm) => setMore(cm) : undefined}
          onPin={(cm) => void pin(cm)}
          sort={sort}
          setSort={setSort}
          oneLesson={!!lessonId}
          onJump={jump}
        />
        {sheets}
      </>
    );

  return (
    <View nativeID={full || readOnly ? undefined : COMMENTS_ANCHOR}>
      <Section title={`留言板${list ? `（${count}）` : ""}`} action={threads.length > 1 ? <SortTabs sort={sort} setSort={setSort} color={c.accentText} muted={c.textMuted} /> : undefined}>
        {member || readOnly ? null : (
          <TextInput {...NO_AUTOFILL}
            value={guestName}
            onChangeText={setGuestName}
            placeholder="你的稱呼（選填，不填＝訪客）"
            placeholderTextColor={c.textMuted}
            accessibilityLabel="你的稱呼（選填）"
            maxLength={20}
            style={[styles.nameInput, typo.callout, { color: c.text, borderColor: c.border, backgroundColor: c.background }]}
          />
        )}
        {readOnly ? null : <Composer value={text} onChange={setText} busy={busy} placeholder="留言或提問（@ 標記分享者）" onSend={async () => void ((await send(text)) && setText(""))} />}
        {board?.note && !readOnly ? (
          <View style={styles.boardNote}>
            <Ionicons name="notifications-outline" size={16} color={c.textMuted} />
            <AppText variant="callout" tone="muted" style={{ flexShrink: 1 }}>
              {board.note}
            </AppText>
          </View>
        ) : null}
        {error && !list ? <NoticeBox tone="danger" text={error} /> : null}
        {list && !threads.length ? (
          <AppText variant="callout" tone="muted">
            {readOnly ? "還沒有留言。" : "還沒有留言，成為第一個留言的人吧。"}
          </AppText>
        ) : null}
        {shown.length ? (
          <View style={[styles.box, { borderColor: c.border, backgroundColor: c.surface }]}>
            {shown.map(({ top, replies }, i) => (
              <View key={top.id} style={[styles.thread, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}>
                {row(top, false)}
                {replies.map((r) => row(r, true))}
                {reply && (reply.to.id === top.id || reply.to.parentId === top.id) ? (
                  <View style={styles.replyBox}>
                    <Composer
                      autoFocus
                      value={reply.text}
                      onChange={(t) => setReply({ ...reply, text: t })}
                      busy={busy}
                      placeholder={`回覆 ${reply.to.authorName}…`}
                      onSend={async () => void ((await send(reply.text, reply.to.id)) && setReply(null))}
                      onCancel={() => setReply(null)}
                    />
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}
        {!full && threads.length > shown.length ? <Button variant="secondary" icon="chatbubbles-outline" label={`看全部 ${count} 則留言`} onPress={goFull} /> : null}
      </Section>
      {sheets}
    </View>
  );
}

/** 排序：最新／最多讚（杜杜龍 2026-12-23）；兩串以上留言才出現。一般留言板與短影音面板共用。 */
export type Sort = "new" | "top";
export function SortTabs({ sort, setSort, color, muted }: { sort: Sort; setSort: (s: Sort) => void; color: string; muted: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
      {([["new", "最新"], ["top", "最多讚"]] as const).map(([k, label]) => (
        <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: sort === k }} accessibilityLabel={`留言排序：${label}`} hitSlop={{ top: 12, bottom: 12, left: 7, right: 7 }} onPress={() => setSort(k)}>
          <Text style={{ fontSize: 14, lineHeight: 20, fontWeight: sort === k ? "800" : "500", color: sort === k ? color : muted }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** 選單裡的「置頂／取消置頂」（這筆教材的分享者、主辦中心管理員、超級管理員）。 */
export function PinRow({ cm, color, onPress }: { cm: CourseComment; color?: string; onPress: () => void }) {
  return (
    <SheetRow
      chevron={false}
      leading={<Ionicons name={cm.pinned ? "pin" : "pin-outline"} size={22} color={color} />}
      title={cm.pinned ? "取消置頂" : "置頂這則留言"}
      subtitle={cm.pinned ? undefined : cm.whole ? "排在最前面；整門課程的留言最多置頂一則" : "排在最前面；同一筆教材最多置頂一則"}
      onPress={onPress}
    />
  );
}

/** 播到第幾秒 → 12:35、1:02:03。 */
export function atText(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const ss = String(sec % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** 留言者頭像＋獎銜獎章重疊（全站留言同一個；獎章在照片右上角、突出約 20%）。 */
export function CommentAvatar({ cm, small, size = COMMENT_AVATAR }: { cm: CourseComment; small?: boolean; size?: number }) {
  const b = small ? 22 : 26;
  return (
    <View>
      <MemberAvatar sub={cm.authorSub} size={size} name={cm.authorName} fallback={<Avatar uri={cm.authorAvatar} name={cm.authorName} size={size} />} />
      {cm.authorBadge ? (
        <View pointerEvents="none" style={{ position: "absolute", top: -Math.round(b * 0.2), right: -Math.round(b * 0.2) }}>
          <StaticRankBadge url={cm.authorBadge} label={cm.authorRank} art={cm.authorBadgeArt} width={capOverlayBadgeWidth(b, b, cm.authorBadgeArt)} maxHeight={small ? 30 : 36} />
        </View>
      ) : null}
    </View>
  );
}

/** 一則留言（主留言或回覆）。 */
function CommentRow({ cm, isReply, focus, onReply, onEdit, onDelete, onMore, onJump, likeBase, source }: { cm: CourseComment; isReply: boolean; focus: boolean; onReply?: () => void; onEdit?: () => void; onDelete?: () => void; onMore?: () => void; onJump: (lessonId: string, sec?: number) => void; likeBase: string; /** 上面那行小字：full＝哪一筆教材＋時間點、time＝只有時間點（畫面上全是同一筆）、none＝不顯示。 */ source: "full" | "time" | "none" }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const know = useAskChip();
  const center = cm.authorCenter ? centerTitle(cm.authorCenter) : "";
  const long = cm.body.length > 90 || cm.body.split("\n").length > 4;
  const name = `${cm.authorName}${cm.guest ? "（訪客）" : ""}${cm.mine ? "（我）" : ""}`;
  const colW = isReply ? CM_COL_REPLY : CM_COL;
  // 杜杜龍 2026-12-10 版面：左右兩欄。左欄由上到下：姓名、中心、照片、獎銜獎章（不顯示獎銜文字）；
  // 右欄：留言附上的影片 → 留言內容 → 讚、回覆…日期、旗子。所有字一樣大（callout）、行高一樣緊密（CM_LINE）。
  return (
    <View nativeID={`cm-${cm.id}`} style={[styles.row, isReply && styles.replyRow, focus && { backgroundColor: c.accentSoft, borderRadius: radius.sm }]}>
      <View style={[styles.leftCol, { width: colW }]}>
        {cm.authorSharer || cm.authorSub ? (
          // 留言者是會員就能點（杜杜龍 2026-12-23 全站一致；分享者用分享者名字、其他會員用會員編號；訪客不能點）：點名字冒出「認識他」（浮起來暫時蓋住右邊，不改排版）。
          <View style={{ alignSelf: "stretch", zIndex: 3 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${cm.authorName}，點一下顯示「認識他」`} hitSlop={{ top: 8, bottom: 8 }} onPress={know.toggle}>
              <FitLine text={name} width={colW} bold />
            </Pressable>
            {know.open ? (
              <View style={styles.floatChipBelow}>
                <AskChip icon="eye-outline" label="認識他" a11y={`認識${cm.authorSharer || cm.authorName}`} onPress={() => { know.close(); router.push((cm.authorSharer ? `/people?name=${encodeURIComponent(cm.authorSharer)}` : `/people?sub=${encodeURIComponent(cm.authorSub!)}`) as never); }} />
              </View>
            ) : null}
          </View>
        ) : (
          <FitLine text={name} width={colW} bold />
        )}
        {center ? <FitLine text={center} width={colW} muted /> : null}
        {/* 獎銜獎章放在照片內部的右上角，可以突出照片外約 20%（杜杜龍 2026-12-10）。 */}
        {/* 往下留出獎章突出的那 20%，才不會蓋到中心的字。 */}
        <View style={{ marginTop: isReply ? 6 : 7 }}>
          <CommentAvatar cm={cm} small={isReply} />
        </View>
        {cm.hidden ? <Pill label="已隱藏" tone="danger" /> : null}
      </View>
      <View style={styles.rightCol}>
        <SourceLine cm={cm} isReply={isReply} source={source} onJump={onJump} />
        <Pressable disabled={!long} onPress={() => setOpen((v) => !v)} accessibilityLabel={long ? (open ? "收起留言" : "展開完整留言") : undefined}>
          <Body cm={cm} lines={long && !open ? 4 : undefined} />
          {long && !open ? (
            <AppText variant="headline" style={[styles.bodyText, { color: c.accentText, fontWeight: "700" }]}>
              …展開
            </AppText>
          ) : null}
        </Pressable>
        <View style={[styles.actions, styles.actionsBottom]}>
          {cm.hidden ? null : <LikeAct cm={cm} base={likeBase} />}
          {onReply ? <Act label="回覆" onPress={onReply} /> : null}
          {onEdit ? <Act label="編輯" onPress={onEdit} /> : null}
          {onDelete ? <Act label="刪除" danger onPress={onDelete} /> : null}
          {/* 日期時間放在旗子的左邊（杜杜龍 2026-12-10）。 */}
          <AppText variant="callout" tone="muted" numberOfLines={1} style={[styles.line, { marginLeft: 4, marginRight: 2, flexShrink: 1 }]}>
            {`${ago(cm.createdAt)}${cm.editedAt ? "・已編輯" : ""}`}
          </AppText>
          {/* 「更多」鈕＝旗子圖案（杜杜龍 2026-12-10 選第 16 號；同日改小成 13）。 */}
          {onMore ? <Act label="" icon="flag-outline" a11y="更多（檢舉、封鎖）" onPress={onMore} /> : null}
        </View>
      </View>
    </View>
  );
}

/**
 * 左欄的一行字（姓名、中心）（杜杜龍 2026-12-10）：強制一行、置中；字太多先縮小（最小 10），還放不下才「…」。
 */
function FitLine({ text, width, bold, muted }: { text: string; width: number; bold?: boolean; muted?: boolean }) {
  const [need, setNeed] = useState(0);
  // 姓名 14、中心 12（杜杜龍 2026-12-10 再縮小）。行高緊密（字級＋2），姓名與中心上下貼齊。
  const base = bold ? CM_NAME_FONT : CM_CENTER_FONT;
  const size = need > width ? Math.max(10, Math.floor(((base * width) / need) * 10) / 10) : base;
  const look = [{ fontSize: base, lineHeight: base + 2 }, bold ? { fontWeight: "800" as const } : null];
  return (
    <View style={{ width, alignItems: "center" }}>
      <AppText variant="callout" tone={muted ? "muted" : "default"} numberOfLines={1} style={[look, { fontSize: size, lineHeight: base + 2, maxWidth: width }]}>
        {text}
      </AppText>
      {/* 量原本字級要多寬（看不到、不佔位置）。 */}
      <View style={styles.measureBox} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.measure}>
          <AppText variant="callout" numberOfLines={1} style={look} onLayout={(e) => setNeed(e.nativeEvent.layout.width)}>
            {text}
          </AppText>
        </View>
      </View>
    </View>
  );
}

/**
 * 內容上面那行小字（杜杜龍 2026-12-23）：「置頂」「分享者」小標籤＋這則留言是哪一筆教材的（同一則主留言底下的回覆都是同一筆，不重複寫）。
 * 沒在看任何教材時留的＝「整門課程」；教材已經刪掉＝「教材已移除」。
 */
function SourceLine({ cm, isReply, source, onJump }: { cm: CourseComment; isReply: boolean; source: "full" | "time" | "none"; onJump: (lessonId: string, sec?: number) => void }) {
  const { c } = useTheme();
  const tag = (label: string, icon: keyof typeof Ionicons.glyphMap | null, solid: boolean) => (
    <View style={[styles.tag, { backgroundColor: solid ? c.accent : c.accentSoft }]}>
      {icon ? <Ionicons name={icon} size={11} color={solid ? c.textOnAccent : c.accentText} /> : null}
      <Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "700", color: solid ? c.textOnAccent : c.accentText }}>{label}</Text>
    </View>
  );
  const link = source !== "none" && !isReply && cm.lessonId && cm.lessonTitle && (source === "full" || cm.atSec != null);
  const plain = source === "full" && !isReply && !cm.lessonId ? (cm.whole ? "整門課程" : "教材已移除") : "";
  if (!cm.pinned && !cm.bySharer && !link && !plain) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 }}>
      {cm.pinned ? tag("置頂", "pin", true) : null}
      {cm.bySharer ? tag("分享者", null, false) : null}
      {link ? <LessonLink id={cm.lessonId!} title={source === "time" ? "" : cm.lessonTitle!} sec={cm.atSec} onJump={onJump} /> : null}
      {plain ? (
        <AppText variant="callout" tone="muted" numberOfLines={1} style={[styles.line, { flexShrink: 1 }]}>
          {plain}
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * 留言附上的影片（杜杜龍 2026-12-10）：和時間一樣大小的小字「▶ 那一堂的名稱 12:35」；點名稱旁邊冒出「看影片」小膠囊（和「認識他」同一個共用模組 ui/ask-chip.tsx），
 * 按了才跳過去（有時間點就從那一秒播，杜杜龍 2026-12-23）；約 3 秒沒點自動收起。title 空白＝只顯示時間點。
 */
function LessonLink({ id, title, sec, onJump }: { id: string; title: string; sec?: number; onJump: (lessonId: string, sec?: number) => void }) {
  const { c } = useTheme();
  const ask = useAskChip();
  const time = sec != null ? atText(sec) : "";
  return (
    <View style={[styles.lessonLine, { flexShrink: 1, minWidth: 0 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`留言提到的影片：${[title, time].filter(Boolean).join(" ")}，點一下顯示「看影片」`} hitSlop={{ top: 8, bottom: 8 }} onPress={ask.toggle} style={styles.lessonName}>
        <Ionicons name="play-circle" size={13} color={c.accentText} />
        {title ? (
          <AppText variant="callout" numberOfLines={1} style={[styles.line, { flexShrink: 1, color: c.accentText }]}>
            {title}
          </AppText>
        ) : null}
        {time ? (
          <AppText variant="callout" numberOfLines={1} style={[styles.line, { flexShrink: 0, color: c.accentText, fontWeight: "700" }]}>
            {time}
          </AppText>
        ) : null}
      </Pressable>
      {ask.open ? (
        <AskChip icon="eye-outline" label="看影片" a11y={`看影片${title ? `「${title}」` : ""}${time ? `，從 ${time} 開始` : ""}`} onPress={() => { ask.close(); onJump(id, sec); }} />
      ) : null}
    </View>
  );
}

/**
 * 按讚（杜杜龍 2026-12-10）：時間後面一顆「讚」＋讚數；會員、訪客都能按，再按一次收回。按下立刻變色（先改畫面再送出），失敗就改回來。
 */
export function LikeAct({ cm, base, ig }: { cm: CourseComment; base: string; /** 短影音留言（IG 樣式）：愛心在上、數字在下，直排。 */ ig?: boolean }) {
  const { c } = useTheme();
  const [st, setSt] = useState({ liked: !!cm.liked, likes: cm.likes ?? 0 });
  const busy = useRef(false);
  useEffect(() => setSt({ liked: !!cm.liked, likes: cm.likes ?? 0 }), [cm.liked, cm.likes]);
  const toggle = async () => {
    if (busy.current) return;
    busy.current = true;
    const prev = st;
    const next = !st.liked;
    setSt({ liked: next, likes: Math.max(0, st.likes + (next ? 1 : -1)) });
    try {
      const r = await api<{ liked: boolean; likes: number }>("POST", `${base}/${cm.id}/like`, { like: next });
      setSt({ liked: r.liked, likes: r.likes });
    } catch (e) {
      setSt(prev);
      flashText((e as Error).message);
    } finally {
      busy.current = false;
    }
  };
  const color = st.liked ? c.danger : c.textMuted; // 按過＝紅色愛心＋紅字（杜杜龍 2026-12-10 改愛心）
  if (ig)
    return (
      <Pressable accessibilityRole="button" accessibilityState={{ selected: st.liked }} accessibilityLabel={`${st.liked ? "收回讚" : "按讚"}，目前 ${st.likes} 個讚`} hitSlop={8} onPress={() => void toggle()} style={({ pressed }) => [{ width: 40, alignItems: "center", gap: 2, paddingTop: 2 }, pressed && { opacity: 0.6 }]}>
        <Ionicons name={st.liked ? "heart" : "heart-outline"} size={20} color={st.liked ? "#FF3040" : "#A8A8A8"} />
        {st.likes > 0 ? <Text style={{ color: "#A8A8A8", fontSize: 12, lineHeight: 15 }}>{st.likes}</Text> : null}
      </Pressable>
    );
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: st.liked }} accessibilityLabel={`${st.liked ? "收回讚" : "按讚"}，目前 ${st.likes} 個讚`} hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }} onPress={() => void toggle()} style={({ pressed }) => [styles.act, styles.like, pressed && { opacity: 0.6 }]}>
      {/* 按讚改成愛心（杜杜龍 2026-12-10），按過＝紅色實心。 */}
      <Ionicons name={st.liked ? "heart" : "heart-outline"} size={14} color={color} />
      <AppText variant="callout" style={[styles.line, { fontWeight: "800", color }]}>
        {st.likes > 0 ? `讚 ${st.likes}` : "讚"}
      </AppText>
    </Pressable>
  );
}

/** 小字操作鈕（字小、但按得到的範圍有 44 高）。 */
function Act({ label, icon, a11y, danger, onPress }: { label: string; icon?: keyof typeof Ionicons.glyphMap; a11y?: string; danger?: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y ?? label} hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }} onPress={onPress} style={({ pressed }) => [styles.act, pressed && { opacity: 0.6 }]}>
      {icon ? <Ionicons name={icon} size={13} color={danger ? c.danger : c.textMuted} /> : null}
      {label ? <AppText variant="callout" style={[styles.line, { fontWeight: "800", color: danger ? c.danger : c.textMuted }]}>
        {label}
      </AppText> : null}
    </Pressable>
  );
}

/** 留言內容：「@名字」標成綠色粗體，點了到那位分享者的個人頁。 */
export function Body({ cm, lines, style, mentionColor }: { cm: CourseComment; lines?: number; style?: object; mentionColor?: string }) {
  const { c } = useTheme();
  // 點「@名字」不直接跳頁（杜杜龍 2026-12-10：避免誤觸離開畫面）：先在留言下面冒「認識他」膠囊（AskChip），按了才到那位分享者的個人頁。
  const ask = useAskChip();
  // 點到的是第幾段（同一個名字出現兩次時，膠囊只冒在點的那一個右邊）。
  const [at, setAt] = useState(-1);
  const names = [...new Set(cm.mentions ?? [])].filter(Boolean).sort((a, b) => b.length - a.length);
  if (!names.length)
    return (
      <AppText variant="headline" selectable numberOfLines={lines} style={[styles.bodyText, style]}>
        {cm.body}
      </AppText>
    );
  const parts = cm.body.split(new RegExp(`([@＠](?:${names.map(escapeRe).join("|")}))`, "g"));
  const tap = (i: number) => {
    if (ask.open && at === i) return ask.close();
    setAt(i);
    if (!ask.open) ask.toggle();
  };
  // 「認識他」膠囊直接冒在被點的名字右手邊（杜杜龍 2026-12-10：和課程＞列表分享者同一個做法，不另起一行、不重複名字）。
  // 膠囊是「浮上來暫時蓋住後面的字」，不佔位置、不改變文字排版（杜杜龍 2026-12-10），約 3 秒自動收起。
  return (
    <AppText variant="headline" numberOfLines={lines} style={[styles.bodyText, style]}>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <Fragment key={i}>
            <Text accessibilityRole="button" accessibilityLabel={`${p.slice(1)}，點一下顯示「認識他」`} onPress={() => tap(i)} style={{ color: mentionColor ?? c.accentText, fontWeight: "800" }}>
              {p}
            </Text>
            {ask.open && at === i ? (
              <View style={styles.inlineChip}>
                <View style={styles.inlineChipFloat}>
                <AskChip icon="eye-outline" label="認識他" a11y={`認識${p.slice(1)}`} onPress={() => { ask.close(); router.push(`/people?name=${encodeURIComponent(p.slice(1))}`); }} />
                </View>
              </View>
            ) : null}
          </Fragment>
        ) : (
          p
        ),
      )}
    </AppText>
  );
}

export function Avatar({ uri, name, size }: { uri?: string; name: string; size: number }) {
  const { c } = useTheme();
  const [bad, setBad] = useState(false);
  const box = { width: size, height: size, borderRadius: size / 2 };
  return uri && !bad ? (
    <Image source={{ uri }} onError={() => setBad(true)} style={[box, { backgroundColor: c.surfaceMuted }]} accessibilityIgnoresInvertColors />
  ) : (
    <View style={[box, { backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }]}>
      <AppText variant="caption" style={{ color: c.accentText, fontWeight: "800" }}>
        {name.trim().slice(0, 1) || "?"}
      </AppText>
    </View>
  );
}

/** 輸入框＋送出鈕；打到「@字」時下面跳出分享者名字可以點選。 */
function Composer({ value, onChange, onSend, onCancel, busy, placeholder, autoFocus, noSend, known }: { value: string; onChange: (v: string) => void; onSend?: () => void; onCancel?: () => void; busy: boolean; placeholder: string; autoFocus?: boolean; noSend?: boolean; /** 已經確認過的標記名字（編輯留言時＝原本標記到的）。 */ known?: string[] }) {
  const { c } = useTheme();
  const [h, setH] = useState(INPUT_MIN);
  // 已確認的標記（從下面的名字膠囊點選過的）：輸入框裡的「@名字」也用留言裡同一個綠色（杜杜龍 2026-12-10）。
  const [picked, setPicked] = useState<string[]>(known ?? []);
  const [scrollY, setScrollY] = useState(0);
  const marks = [...new Set(picked)].filter((n) => value.includes(`@${n}`) || value.includes(`＠${n}`)).sort((a, b) => b.length - a.length);
  const overlay = Platform.OS === "web" && marks.length > 0;
  useEffect(() => {
    if (!value) setH(INPUT_MIN);
  }, [value]);
  const q = /[@＠]([^\s@＠]{0,20})$/.exec(value)?.[1] ?? null;
  const hints = useMentionHints(q);
  const pick = (name: string) => {
    setPicked((p) => (p.includes(name) ? p : [...p, name]));
    onChange(value.replace(/[@＠][^\s@＠]{0,20}$/, `@${name} `));
  };
  const can = !busy && !!value.trim();
  // 鍵盤收起（杜杜龍 2026-12-13 第5款＋第3款）：在這個框打字時，框的左邊出現「⌄」收鍵盤，和右邊的送出同一列（不另外浮一條）。
  const [focused, setFocused] = useState(false);
  const kbMine = useKeyboardOwner(focused ? { inline: true } : null);
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.composer}>
        {kbMine ? <KeyboardDismissButton compact /> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          {overlay ? (
            // 網頁：輸入框的字設成透明（游標照常），底下疊一層一模一樣排版的文字，把已確認的「@名字」上綠色；輸入框捲動時跟著捲。
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.input, { borderColor: "transparent", overflow: "hidden", backgroundColor: c.background }]}>
              <Text style={[typo.callout, { color: c.text, transform: [{ translateY: -scrollY }] }, WRAP_LIKE_INPUT]}>
                {value.split(new RegExp(`([@＠](?:${marks.map(escapeRe).join("|")}))`, "g")).map((p, i) =>
                  i % 2 === 1 ? (
                    <Text key={i} style={{ color: c.accentText }}>
                      {p}
                    </Text>
                  ) : (
                    p
                  ),
                )}
              </Text>
            </View>
          ) : null}
          <TextInput {...NO_AUTOFILL}
            value={value}
            onChangeText={onChange}
            placeholder={placeholder}
            placeholderTextColor={c.textMuted}
            accessibilityLabel={placeholder}
            multiline
            autoFocus={autoFocus}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            maxLength={500}
            onScroll={(e) => setScrollY(e.nativeEvent.contentOffset?.y ?? 0)}
            onContentSizeChange={(e) => {
              // 杜杜龍 2026-12-11：網頁版量到的高度永遠 ≥ 目前高度，若每次都「＋2」設回去會一路長高、
              // 拉動視窗時連鎖重繪超過上限而當機（React 錯誤 185）。差 2 以內視為沒變。
              const next = Math.max(INPUT_MIN, Math.min(noSend ? 260 : 140, Math.ceil(e.nativeEvent.contentSize.height) + 2));
              setH((cur) => (Math.abs(next - cur) <= 2 ? cur : next));
            }}
            style={[styles.input, typo.callout, { flexGrow: 0, flexShrink: 0, flexBasis: "auto", height: h, color: c.text, borderColor: c.border, backgroundColor: c.background }, overlay ? ({ color: "transparent", caretColor: c.text, backgroundColor: "transparent" } as object) : null]}
          />
        </View>
        {noSend ? null : (
          <Pressable accessibilityRole="button" accessibilityLabel="送出留言" disabled={!can} onPress={onSend} style={[styles.send, { backgroundColor: c.accent, opacity: can ? 1 : 0.4 }]}>
            <Ionicons name="send" size={18} color={c.textOnAccent} />
          </Pressable>
        )}
      </View>
      {hints.length ? (
        <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {hints.map((n) => (
            <Pressable key={n} accessibilityRole="button" accessibilityLabel={`標記 ${n}`} onPress={() => pick(n)} style={[styles.hint, { borderColor: c.accent, backgroundColor: c.accentSoft }]}>
              <AppText variant="callout" style={{ color: c.accentText, fontWeight: "700" }}>{`＠${n}`}</AppText>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {onCancel ? (
        <Pressable accessibilityRole="button" onPress={onCancel} hitSlop={8} style={{ alignSelf: "flex-start" }}>
          <AppText variant="caption" tone="muted" style={{ fontWeight: "700" }}>
            取消回覆
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** 訪客的稱呼（選填）：記在這台裝置；登入會員用會員名字，不讀不存。 */
const GUEST_NAME_KEY = "hglobal:learn:guest-name";
function useGuestName(on: boolean): [string, (v: string) => void] {
  const [name, setName] = useState("");
  useEffect(() => {
    if (on) void AsyncStorage.getItem(GUEST_NAME_KEY).then((v) => v && setName(v)).catch(() => undefined);
  }, [on]);
  const set = (v: string) => {
    setName(v);
    void AsyncStorage.setItem(GUEST_NAME_KEY, v.trim()).catch(() => undefined);
  };
  return [name, set];
}

/** 「@」後面打的字 → 資料庫裡的分享者名字（已綁定會員的排前面）。q＝null 表示現在沒有在打 @。 */
export function useMentionHints(q: string | null): string[] {
  const [hints, setHints] = useState<string[]>([]);
  useEffect(() => {
    if (q === null) return setHints([]);
    let live = true;
    const t = setTimeout(() => {
      api<string[]>("GET", `/comments/mention-hints?q=${encodeURIComponent(q)}`)
        .then((r) => live && setHints(r.slice(0, 12)))
        .catch(() => live && setHints([]));
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);
  return q === null ? [] : hints;
}

/** 留言時間：剛剛、N 分鐘前、N 小時前、今年＝月/日、更早＝年/月/日。 */
export function ago(iso: string): string {
  const d = new Date(iso);
  const min = Math.floor((Date.now() - d.getTime()) / 60000);
  if (min < 1) return "剛剛";
  if (min < 60) return `${min} 分鐘前`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} 小時前`;
  const md = `${d.getMonth() + 1}/${d.getDate()}`;
  return d.getFullYear() === new Date().getFullYear() ? md : `${d.getFullYear()}/${md}`;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 疊在輸入框底下的文字，折行方式和網頁輸入框（textarea）一樣。 */
const WRAP_LIKE_INPUT = { whiteSpace: "pre-wrap", overflowWrap: "break-word", wordBreak: "break-word" } as unknown as object;

/** 留言區統一字級、行高（callout 14／20）。 */
const CM_FONT = typo.callout.fontSize;
const CM_LINE = typo.callout.lineHeight;
/** 左欄姓名、中心字級（杜杜龍 2026-12-10 再縮小：姓名 14、中心 12）。 */
const CM_NAME_FONT = typo.callout.fontSize;
const CM_CENTER_FONT = typo.caption.fontSize;
/** 左欄寬度（主留言／回覆）。 */
const CM_COL = 64;
const CM_COL_REPLY = 56;

const styles = StyleSheet.create({
  boardNote: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: -4 },
  like: { flexDirection: "row", alignItems: "center", gap: 3 },
  // 文字裡的「認識他」膠囊：和那一行文字垂直置中（網頁 vertical-align: middle）。
  // 不佔位置（寬高 0），裡面的膠囊浮在名字右邊、垂直置中蓋住後面的字（杜杜龍 2026-12-10：觸發時不改變排版）。
  inlineChip: { width: 0, height: 0, overflow: "visible", ...(Platform.OS === "web" ? ({ verticalAlign: "middle", display: "inline-flex" } as object) : {}) },
  inlineChipFloat: { position: "absolute", left: 4, top: -9, zIndex: 3, ...(Platform.OS === "web" ? ({ width: "max-content" } as object) : {}) },
  box: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.sm, paddingVertical: 2 },
  thread: { paddingVertical: 4 },
  row: { flexDirection: "row", gap: space.sm, paddingVertical: 4, paddingHorizontal: 2 },
  // 左欄：姓名、中心、照片、獎章（由上到下置中）。
  leftCol: { alignItems: "center" },
  floatChipBelow: { position: "absolute", top: "100%", left: 0, zIndex: 3, ...(Platform.OS === "web" ? ({ width: "max-content" } as object) : {}) },
  // 留言區每一行同樣的字級與行高（杜杜龍 2026-12-10：字全部一樣大、行距緊密一樣高）。
  line: { fontSize: CM_FONT, lineHeight: CM_LINE },
  // 留言內容：和頁面上的本文標題（例如區塊「台中場」，headline 17／24）一樣大，但不粗體（杜杜龍 2026-12-10）。
  bodyText: { fontWeight: "400" },
  // 右欄：讚、回覆那一列固定靠下（杜杜龍 2026-12-10），左欄比較高時也貼齊底部。
  rightCol: { flex: 1, minWidth: 0 },
  actionsBottom: { marginTop: "auto" },
  tag: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 17, borderRadius: 9, paddingHorizontal: 6, flexShrink: 0 },
  // 外框 1×1 並裁掉：量寬度用的 2000 寬不可以把頁面撐出左右捲動的空間。
  measureBox: { position: "absolute", left: 0, top: 0, width: 1, height: 1, overflow: "hidden", opacity: 0 },
  measure: { width: 2000, flexDirection: "row" },
  replyRow: { marginLeft: 40 },
  replyBox: { marginLeft: 40, paddingVertical: 4 },
  // 動作列一律一行（杜杜龍 2026-12-10：按讚後「刪除」被擠到第二行）：按鈕左右留白縮小，放不下時只縮時間文字。
  actions: { flexDirection: "row", flexWrap: "nowrap", alignItems: "center", columnGap: 0 },
  act: { minHeight: CM_LINE, flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 5, justifyContent: "center", flexShrink: 0 },
  // 送出鈕放在輸入框左邊（杜杜龍 2026-12-10：避免被右下角快捷鈕擋住）。
  composer: { flexDirection: "row-reverse", alignItems: "flex-end", gap: space.sm },
  input: { flex: 1, minHeight: INPUT_MIN, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10, textAlignVertical: "top" },
  send: { width: INPUT_MIN, height: INPUT_MIN, borderRadius: INPUT_MIN / 2, alignItems: "center", justifyContent: "center" },
  nameInput: { minHeight: 44, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  lessonLine: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: CM_LINE },
  lessonName: { flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 1 },
  hint: { minHeight: 36, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, justifyContent: "center" },
});
