import { useEffect, useMemo, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, type CourseSummary, type LockerItem, type LockerKind, type LockerView } from "@/api/client";
import { CHAT_COLOR } from "@/features/chat/chat-ui";
import { Check } from "@/features/chat/chat-forward";
import type { SearchLesson } from "@/features/courses/course-search";
import { LIST_CARD, MetaLine } from "@/features/courses/compact-row";
import { PersonCourseRow, PersonLessonRow, type PersonLesson } from "@/features/people/people-rows";
import { useBackToClose } from "@/lib/back-close";
import { lessonHref } from "@/lib/lesson-href";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { Button, Card, Icon, SafeImage } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";

/**
 * 聊天室左下角「＋」（杜杜龍 2026-12-19，仿 LINE）：按了先跳出上拉選單，按鈕排兩列（每列四格對齊）：
 * 第一列 照片、影片、檔案；第二列 我的雲端、我的上台、課程教材、好友名片。最下方固定「關閉」鈕（上拉選單共用規則）。
 * 照片／影片／檔案／我的雲端要有自己的 Line雲端頻道才能用（檔案只存在傳送者的雲頻道）；不能用時維持顯示、灰色不能按，下面小字說明原因。
 */
export type ChatPlusPick = "photo" | "video" | "file" | "locker" | "stage" | "course" | "contact";
/** 「檔案」只列文件類：手機不會再跳出相機、攝影機，直接進檔案選擇頁。 */
/**
 * 「檔案」只挑文件（杜杜龍 2026-12-19：安卓按了會跳出一大堆相片的「最近」）。
 * 一律寫明確的檔案類型，不可以寫 application/*、text/* 或手機認不得的副檔名（.key、.pages…）：
 * 安卓瀏覽器只要有一個認不得就改成「全部檔案」，選擇器就會先列出照片。
 */
export const CHAT_FILE_ACCEPT = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
  "application/zip",
].join(",");
type PlusBtn = { key: ChatPlusPick; icon: string; label: string; needFile: boolean };
const PLUS_ROWS: PlusBtn[][] = [
  [
    { key: "photo", icon: "image-outline", label: "照片", needFile: true },
    { key: "video", icon: "videocam-outline", label: "影片", needFile: true },
    { key: "file", icon: "folder-outline", label: "檔案", needFile: true },
  ],
  [
    { key: "locker", icon: "cloud-outline", label: "我的雲端", needFile: true },
    { key: "stage", icon: "mic-outline", label: "我的上台", needFile: false },
    { key: "course", icon: "book-outline", label: "課程教材", needFile: false },
    { key: "contact", icon: "person-circle-outline", label: "好友名片", needFile: false },
  ],
];

export function ChatPlusSheet({ canFile, onPick, onClose }: { /** null＝還在確認；ok＝可以傳檔案。 */ canFile: { ok: boolean; why: string } | null; onPick: (k: ChatPlusPick) => void; onClose: () => void }) {
  const { c } = useTheme();
  const fileOff = !!canFile && !canFile.ok;
  return (
    <BottomSheet onClose={onClose}>
      {PLUS_ROWS.map((row, i) => (
        <View key={i} style={{ flexDirection: "row", paddingTop: i ? 0 : 8 }}>
          {row.map((b) => {
            const off = b.needFile && fileOff;
            return (
              <Pressable
                key={b.key}
                accessibilityRole="button"
                accessibilityLabel={off ? `${b.label}（目前不能用）` : b.label}
                accessibilityState={{ disabled: off }}
                disabled={off}
                onPress={() => onPick(b.key)}
                style={{ width: "25%", alignItems: "center", gap: 6, paddingVertical: 8, opacity: off ? 0.35 : 1 }}
              >
                <View style={{ width: 54, height: 54, borderRadius: 16, borderWidth: 1.5, borderColor: c.border, alignItems: "center", justifyContent: "center" }}>
                  <Icon name={b.icon as never} size={28} color={c.text} />
                </View>
                <Text numberOfLines={2} style={{ fontSize: 14, lineHeight: 18, color: c.text, textAlign: "center", maxWidth: "96%" }}>{b.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
      {fileOff ? <Text style={{ fontSize: 13, lineHeight: 19, color: c.textMuted, paddingHorizontal: 12, paddingBottom: 8 }}>{`照片、影片、檔案、我的雲端目前不能用：${canFile!.why}`}</Text> : null}
      <View style={{ paddingHorizontal: 12, paddingTop: 4, paddingBottom: 8 }}>
        <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
      </View>
    </BottomSheet>
  );
}

/** 全螢幕挑選畫面的外框（標題列：左邊關閉、右邊按鈕）。 */
function PickFrame({ title, button, onClose, children }: { title: string; button?: { label: string; disabled: boolean; onPress: () => void }; onClose: () => void; children: React.ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  useBackToClose(onClose);
  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <View style={{ flexDirection: "row", alignItems: "center", minHeight: 56, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: c.border }}>
          <Pressable accessibilityRole="button" accessibilityLabel="關閉" onPress={onClose} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
            <Icon name="close" size={28} color={c.text} />
          </Pressable>
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 18, fontWeight: "700", color: c.text }}>{title}</Text>
          {button ? (
            <Pressable accessibilityRole="button" accessibilityLabel={button.label} disabled={button.disabled} onPress={button.onPress} style={{ minWidth: 72, height: 40, marginRight: 8, borderRadius: 20, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: CHAT_COLOR.green, opacity: button.disabled ? 0.4 : 1 }}>
              <Text style={{ color: "#FFFFFF", fontSize: 16, fontWeight: "700" }}>{button.label}</Text>
            </Pressable>
          ) : null}
        </View>
        {children}
      </View>
    </Modal>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const { c } = useTheme();
  return (
    <View style={{ paddingHorizontal: 10, paddingTop: 10 }}>
      <TextInput
        accessibilityLabel={placeholder}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.textMuted}
        style={[{ height: 44, borderRadius: 22, paddingHorizontal: 16, fontSize: 16, backgroundColor: c.surface, color: c.text, borderWidth: 1, borderColor: c.border }, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]}
      />
    </View>
  );
}

/** 同一列的篩選膠囊（放不下就縮小字）。 */
function Pills<T extends string>({ list, on, onPick }: { list: { key: T; label: string }[]; on: T; onPick: (k: T) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 6, paddingHorizontal: 10, paddingVertical: 10 }}>
      {list.map((t) => {
        const sel = on === t.key;
        return (
          <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected: sel }} onPress={() => onPick(t.key)} style={{ flex: 1, minWidth: 0, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: sel ? c.text : "transparent", borderWidth: 1, borderColor: sel ? c.text : c.border }}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontSize: 14, fontWeight: "600", color: sel ? c.background : c.text }}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * 我的雲端（杜杜龍 2026-12-19）：從自己 Line雲端頻道裡已經存好的照片、影片、檔案直接挑來傳（可以複選，最多 10 個），
 * 不用重新上傳，也不會多存一份（訊息只記檔案編號）。連結不列（連結請直接貼在訊息裡）。
 */
type LockerTab = "all" | Exclude<LockerKind, "link">;
const LOCKER_TABS: { key: LockerTab; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "image", label: "照片" },
  { key: "video", label: "影片" },
  { key: "file", label: "檔案" },
];
export function ChatLockerPick({ owner, onSend, onClose }: { owner: string; onSend: (itemIds: string[]) => Promise<void>; onClose: () => void }) {
  const { c } = useTheme();
  const [items, setItems] = useState<LockerItem[] | null>(null);
  const [tab, setTab] = useState<LockerTab>("all");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    api<LockerView>("GET", `/locker/view?owner=${encodeURIComponent(owner)}`)
      .then((v) => {
        if (!alive) return;
        const seen = new Map<string, LockerItem>();
        for (const it of [...v.items, ...(v.deepItems ?? [])]) if (it.kind !== "link" && it.ownerSub === owner && !seen.has(it.id)) seen.set(it.id, it);
        setItems([...seen.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)));
      })
      .catch((e) => alive && (flashText((e as Error).message), setItems([])));
    return () => {
      alive = false;
    };
  }, [owner]);
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (items ?? []).filter((it) => (tab === "all" || it.kind === tab) && (!k || it.name.toLowerCase().includes(k)));
  }, [items, tab, q]);
  const toggle = (id: string) =>
    setPicked((o) => {
      if (o.includes(id)) return o.filter((x) => x !== id);
      if (o.length >= 10) {
        flashText("一次最多傳 10 個");
        return o;
      }
      return [...o, id];
    });
  const go = async () => {
    if (!picked.length || busy) return;
    setBusy(true);
    try {
      await onSend(picked);
      onClose();
    } catch (e) {
      flashText((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <PickFrame title={picked.length ? `已選（${picked.length}）` : "從我的雲端挑選"} button={{ label: busy ? "傳送中…" : "傳送", disabled: !picked.length || busy, onPress: () => void go() }} onClose={onClose}>
      <SearchBox value={q} onChange={setQ} placeholder="搜尋檔名" />
      <Pills list={LOCKER_TABS} on={tab} onPick={setTab} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 4, paddingBottom: 16 }}>
        {!items ? <Text style={{ padding: 16, color: c.textMuted }}>讀取中…</Text> : !shown.length ? <Text style={{ padding: 16, color: c.textMuted }}>{q.trim() ? "找不到符合的檔案" : "這一類還沒有檔案"}</Text> : null}
        {shown.map((it) => {
          const on = picked.includes(it.id);
          return (
            <Pressable key={it.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={it.name} onPress={() => toggle(it.id)} style={{ width: "25%", padding: 2 }}>
              <View style={{ aspectRatio: 1, borderRadius: 6, overflow: "hidden", backgroundColor: c.surface, alignItems: "center", justifyContent: "center" }}>
                {it.thumbUrl ? <SafeImage source={{ uri: it.thumbUrl }} style={{ width: "100%", height: "100%" }} resizeMode="cover" /> : (
                  <View style={{ alignItems: "center", gap: 4, paddingHorizontal: 4 }}>
                    <Icon name={it.kind === "video" ? "videocam-outline" : "document-text-outline"} size={30} color={c.textMuted} />
                    <Text numberOfLines={2} style={{ fontSize: 11, color: c.text, textAlign: "center" }}>{it.name}</Text>
                  </View>
                )}
                {it.kind === "video" && it.thumbUrl ? <View style={{ position: "absolute", left: 4, bottom: 4 }}><Icon name="play-circle" size={20} color="#FFFFFF" /></View> : null}
                <View style={{ position: "absolute", right: 4, top: 4 }}>
                  <Check on={on} />
                </View>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </PickFrame>
  );
}

/**
 * 課程教材（杜杜龍 2026-12-19）：挑一門課或一段教材傳給對方，傳出去是「名稱＋網址」，聊天裡自動長出小卡（共用 LinkCard），
 * 對方點了直接進課程。沒打字＝列出最近看過的教材；打字＝搜尋全部課程與教材的名稱。點一列就傳出去（不再多問）。
 */
type HistoryLesson = PersonLesson & { percent: number };
const ORIGIN = "https://learn.hglobal1985.com";
export function ChatCoursePick({ onSend, onClose }: { onSend: (text: string) => Promise<void>; onClose: () => void }) {
  const { c } = useTheme();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const hist = useApi<HistoryLesson[]>("/my/history");
  const courses = useApi<CourseSummary[]>("/courses");
  const idx = useApi<{ lessons: SearchLesson[] }>(q.trim() ? "/search-index" : null);
  const k = q.trim().toLowerCase();
  const found = useMemo(() => {
    if (!k) return null;
    const byId = new Map((courses.data ?? []).map((co) => [co.id, co]));
    const cs = (courses.data ?? []).filter((co) => co.title.toLowerCase().includes(k)).slice(0, 20);
    const ls: PersonLesson[] = [];
    for (const l of idx.data?.lessons ?? []) {
      if (ls.length >= 40) break;
      const co = byId.get(l.courseId);
      if (co && l.title.toLowerCase().includes(k)) ls.push({ id: l.id, courseId: l.courseId, courseTitle: co.title, series: co.series ?? "", title: l.title, block: l.blockId ?? null, eventDate: l.eventDate, minutes: l.minutes, coverUrl: l.coverUrl ?? co.coverUrl, isSpeaker: l.isSpeaker, isSummary: l.isSummary, isShorts: l.isShorts, isFile: l.isFile, isAudio: l.isAudio });
    }
    return { cs, ls };
  }, [k, courses.data, idx.data]);
  const send = async (text: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await onSend(text);
      onClose();
    } catch (e) {
      flashText((e as Error).message);
      setBusy(false);
    }
  };
  const sendLesson = (l: PersonLesson) => void send(`${l.courseTitle} › ${l.title}\n${ORIGIN}${lessonHref(l.courseId, l.id)}`);
  const sendCourse = (co: { id: string; title: string }) => void send(`${co.title}\n${ORIGIN}/course/${co.id}`);
  const note = (t: string) => <Text style={{ padding: 16, color: c.textMuted }}>{t}</Text>;
  const head = (t: string) => <Text style={{ fontSize: 15, fontWeight: "800", color: c.text, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 }}>{t}</Text>;
  return (
    <PickFrame title={busy ? "傳送中…" : "傳課程或教材"} onClose={onClose}>
      <SearchBox value={q} onChange={setQ} placeholder="搜尋課程或教材名稱" />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        {!found ? (
          <>
            {head("最近看過的教材")}
            {!hist.data ? note(hist.error ?? "讀取中…") : !hist.data.length ? note("還沒有播放紀錄，可以在上面搜尋課程或教材") : (
              <Card style={LIST_CARD}>
                {hist.data.slice(0, 50).map((h) => <PersonLessonRow key={h.id} l={h} bare meta={<MetaLine text={`進度 ${h.percent}%`} />} onPress={() => sendLesson(h)} />)}
              </Card>
            )}
          </>
        ) : (
          <>
            {!courses.data || !idx.data ? note("搜尋中…") : !found.cs.length && !found.ls.length ? note("找不到符合的課程或教材") : null}
            {found.cs.length ? (
              <>
                {head(`課程（${found.cs.length}）`)}
                <Card style={LIST_CARD}>
                  {found.cs.map((co) => <PersonCourseRow key={co.id} tile={co} course={{ id: co.id, title: co.title, coverUrl: co.coverUrl, minutes: co.totalMinutes }} bare onPress={() => sendCourse(co)} />)}
                </Card>
              </>
            ) : null}
            {found.ls.length ? (
              <>
                {head(`教材（${found.ls.length}）`)}
                <Card style={LIST_CARD}>
                  {found.ls.map((l) => <PersonLessonRow key={l.id} l={l} bare onPress={() => sendLesson(l)} />)}
                </Card>
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </PickFrame>
  );
}

/**
 * 我的上台（杜杜龍 2026-12-19）：列出自己上台的每一堂（和「我」頁上台同一份資料 `/people?sub=自己`），點一堂就傳出「名稱＋網址」小卡。
 */
export function ChatStagePick({ me, onSend, onClose }: { me: string; onSend: (text: string) => Promise<void>; onClose: () => void }) {
  const { c } = useTheme();
  const [busy, setBusy] = useState(false);
  const p = useApi<{ sharer: { lessons: PersonLesson[] } | null }>(`/people?sub=${encodeURIComponent(me)}`);
  const rows = p.data?.sharer?.lessons ?? [];
  const send = async (l: PersonLesson) => {
    if (busy) return;
    setBusy(true);
    try {
      await onSend(`${l.courseTitle} › ${l.title}\n${ORIGIN}${lessonHref(l.courseId, l.id)}`);
      onClose();
    } catch (e) {
      flashText((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <PickFrame title={busy ? "傳送中…" : "傳我的上台"} onClose={onClose}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 8, paddingBottom: 16 }}>
        {!p.data ? <Text style={{ padding: 16, color: c.textMuted }}>{p.error ?? "讀取中…"}</Text> : !rows.length ? <Text style={{ padding: 16, color: c.textMuted }}>還沒有上台紀錄。管理員把你綁定為上台者後，你上台的教材會出現在這裡。</Text> : (
          <Card style={LIST_CARD}>{rows.map((l) => <PersonLessonRow key={l.id} l={l} bare onPress={() => void send(l)} />)}</Card>
        )}
      </ScrollView>
    </PickFrame>
  );
}
