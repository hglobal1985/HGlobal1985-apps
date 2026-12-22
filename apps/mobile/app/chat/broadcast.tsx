import { dateTime } from "@/features/format";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { api, CHAT_BC_ALL, CHAT_BC_DUTIES, CHAT_BC_IDENTS, CHAT_BC_PARTS_MAX, CHAT_SECRETARY_NAME, type ChatBroadcastInfo, type ChatBroadcastPart, type ChatBroadcastRow, type Rank } from "@/api/client";
import { useChatPlus } from "@/features/chat/chat-plus-kit";
import { confirmDanger } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { useApi } from "@/state/session";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useTheme } from "@/theme/theme";
import { radius, space, type } from "@/theme/tokens";
import { Button, DateSelect, ErrorView, Icon, LoadingView, Screen, SegmentTabs, Select } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { SheetRow } from "@/ui/sheet-row";
import type { IconName } from "@/ui/icon";
import { flashText } from "@/ui/flash-notice";

/**
 * 群發（杜杜龍 2026-12-18 開始；2026-12-22 新架構）：秘書用「寰宇總部」身分；其他已設定中心職務的夥伴用自己的身分（聊天首頁右上角的群發圖示進來）。
 * - 按下發送只記一筆，會員下次打開 App 就看得到（不用等一位一位發）；手機推播同時發。
 * - 內容＝文字＋附件。附件用聊天室同一個「＋」（features/chat/chat-plus-kit.tsx，不可另做）：照片、影片、檔案、我的雲端、我的上台、課程教材、好友名片。
 * - 對象：全體會員，或依中心、獎銜、培訓系統、加入年份、職務、身份篩選（每一類一列，點開在上拉面板裡選；每一類都有「全部」）。
 * - 可以預約時間、先傳給自己看、發出後修改文字或收回；紀錄列顯示已讀人數與推播送到幾台。
 * 對象＝全部已註冊會員（在行動大學登入過的會員，不論有沒有打開過聊天）；獎銜、中心、身份以中央會員資料為準。
 */
let draft = ""; // 離開時選「儲存後離開」：先把寫到一半的訊息留著，下次進來還在

type Who = "all" | "pick";
type Key = "centers" | "ranks" | "systems" | "years" | "duties" | "idents";
type Sel = Record<Key, string[]>;
const EMPTY: Sel = { centers: [], ranks: [], systems: [], years: [], duties: [], idents: [] };
/** 畫面上顯示的名稱：職務、身份存的是代碼；「全部」存成 CHAT_BC_ALL。 */
const nameOf = (k: Key, v: string) => (v === CHAT_BC_ALL ? "全部" : k === "duties" ? (CHAT_BC_DUTIES[v] ?? v) : k === "idents" ? (CHAT_BC_IDENTS[v] ?? v) : v);
/** 一個附件：畫面上列出來的種類與名稱＋送出時給伺服器的內容。 */
type Att = { key: string; kind: ChatBroadcastPart["kind"]; body: string; send: { itemId: string } | { text: string } | { contact: string } };
const ATT_ICON: Record<string, IconName> = { image: "image-outline", video: "videocam-outline", file: "document-outline", contact: "person-circle-outline", text: "link-outline", link: "link-outline" };
const ATT_NAME: Record<string, string> = { image: "照片", video: "影片", file: "檔案", contact: "好友名片", text: "連結", link: "連結" };
type When = "now" | "later";
const pad2 = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, i) => ({ key: String(i), label: `${i} 點` }));
const MINUTES = [0, 10, 20, 30, 40, 50].map((m) => ({ key: String(m), label: `${pad2(m)} 分` }));
/** 篩選條件的順序（杜杜龍 2026-12-18：中心最常用，排第一；每一類都是一列，點開才選，不用滑很久）。 */
const KINDS: { key: Key; title: string; icon: IconName }[] = [
  { key: "centers", title: "中心", icon: "business-outline" },
  { key: "ranks", title: "獎銜", icon: "ribbon-outline" },
  { key: "systems", title: "培訓系統", icon: "git-network-outline" },
  { key: "years", title: "加入年份", icon: "calendar-outline" },
  { key: "duties", title: "職務", icon: "shield-checkmark-outline" },
  { key: "idents", title: "身份", icon: "people-outline" },
];

export default function ChatBroadcastPage() {
  const { c } = useTheme();
  const [info, setInfo] = useState<ChatBroadcastInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState(draft);
  const [who, setWho] = useState<Who>("all");
  const [sel, setSel] = useState<Sel>(EMPTY);
  const [open, setOpen] = useState<Key | null>(null);
  const [n, setN] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [atts, setAtts] = useState<Att[]>([]);
  // 預約發送：日期用共用的 DateSelect，時間用兩個下拉（幾點、幾分，10 分鐘一格）。照使用者當地時間。
  const [when, setWhen] = useState<When>("now");
  const [day, setDay] = useState("");
  const [hour, setHour] = useState("9");
  const [minute, setMinute] = useState("0");
  const [edit, setEdit] = useState<{ b: ChatBroadcastRow; text: string; busy: boolean } | null>(null);
  // 附件：和聊天室同一個「＋」。選到的東西先請伺服器檢查並回它的種類、名稱，再列在輸入框下面。
  const addAtts = async (list: Att["send"][]) => {
    try {
      const room = CHAT_BC_PARTS_MAX - atts.length;
      if (room <= 0) return flashText(`附件最多 ${CHAT_BC_PARTS_MAX} 個`);
      const use = list.slice(0, room);
      const r = await api<{ parts: { kind: ChatBroadcastPart["kind"]; body: string }[] }>("POST", "/chat/broadcast/parts", { items: use });
      setAtts((old) => [...old, ...r.parts.map((p, i) => ({ key: `${Date.now()}-${i}`, kind: p.kind, body: p.body, send: use[i]! }))]);
      if (list.length > room) flashText(`附件最多 ${CHAT_BC_PARTS_MAX} 個，多的沒有加進來`);
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const plus = useChatPlus({ onItems: (ids) => addAtts(ids.map((itemId) => ({ itemId }))), onText: (t) => addAtts([{ text: t }]), onContacts: (subs) => addAtts(subs.map((contact) => ({ contact }))) });
  const rankList = useApi<Rank[]>("/ranks");
  const centerList = useApi<string[]>("/centers");
  const load = useCallback(async () => {
    try {
      setInfo(await api<ChatBroadcastInfo>("GET", "/chat/broadcast"));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
      return undefined;
    }, [load]),
  );
  // 還有沒送完的群發：每 5 秒更新一次進度。
  const running = !!info?.list.some((b) => b.status === "running");
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [running, load]);
  const picked = KINDS.some((k) => sel[k.key].length);
  // 篩選條件一改就重算人數（停手 0.3 秒後才問伺服器）。
  const ask = useRef(0);
  useEffect(() => {
    if (who === "all") return setN(info?.total ?? null);
    if (!picked) return setN(0);
    const my = ++ask.current;
    setN(null);
    const t = setTimeout(() => {
      api<{ n: number }>("POST", "/chat/broadcast/count", sel)
        .then((r) => my === ask.current && setN(r.n))
        .catch(() => undefined);
    }, 300);
    return () => clearTimeout(t);
  }, [who, sel, picked, info?.total]);
  useUnsavedPrompt({
    dirty: (text.trim() !== "" && text !== draft) || atts.length > 0,
    save: () => {
      draft = text;
      return true;
    },
    discard: () => {
      draft = "";
    },
  });
  /** 預約的時間（使用者當地時間 → 世界標準時間字串）；還沒選好或已經過了回空字串。 */
  const sendAt = (() => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    if (when !== "later" || !m) return "";
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(hour), Number(minute), 0);
    return d.getTime() > Date.now() + 60_000 ? d.toISOString() : "";
  })();
  const content = () => ({ body: text, items: atts.map((a) => a.send) });
  const send = async () => {
    if (busy || (!text.trim() && !atts.length) || !n) return;
    if (when === "later" && !sendAt) return flashText("預約的時間要選在現在之後");
    setBusy(true);
    try {
      const r = await api<{ id: number; total: number }>("POST", "/chat/broadcast", { ...content(), ...(who === "all" ? EMPTY : sel), ...(sendAt ? { sendAt } : {}) });
      flashText(sendAt ? `已預約，時間到會發給 ${r.total} 位` : `已發出，${r.total} 位會員打開 App 就看得到`);
      draft = "";
      setText("");
      setAtts([]);
      setWhen("now");
      await load();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // 先傳給自己看：同樣的內容用「寰宇總部」的身分傳進我和總部的對話，直接打開那個對話（看到的就是會員會看到的樣子）。
  const test = async () => {
    if (busy || (!text.trim() && !atts.length)) return;
    setBusy(true);
    try {
      const r = await api<{ convId: number }>("POST", "/chat/broadcast/test", content());
      draft = text; // 回來時內容還在
      router.push(`/chat/${r.convId}` as never);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const saveEdit = async () => {
    if (!edit || edit.busy) return;
    setEdit({ ...edit, busy: true });
    try {
      await api("PUT", `/chat/broadcast/${edit.b.id}`, { body: edit.text });
      setEdit(null);
      flashText("已修改，會員下次打開 App 看到的就是新內容");
      await load();
    } catch (e) {
      flashText((e as Error).message);
      setEdit((x) => (x ? { ...x, busy: false } : x));
    }
  };
  // 已收回的才能從紀錄刪除（杜杜龍 2026-12-22）：訊息早就收回了，這裡只是整理紀錄，按了就生效、不再多問。
  const hide = async (b: ChatBroadcastRow) => {
    try {
      await api("POST", `/chat/broadcast/${b.id}/hide`);
      flashText("已從紀錄刪除");
      await load();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const erase = async (b: ChatBroadcastRow) => {
    const sched = b.state === "sched";
    const ok = await confirmDanger(sched ? "取消預約" : "收回廣播訊息", sched ? "這則預約的群發不會發出去。取消了就救不回來。" : "會從所有收到這次廣播的會員聊天室裡一起刪除，對方畫面上完全看不到、也不會顯示「已收回」；還沒打開 App 的會員就不會再收到。刪了就救不回來。", sched ? "取消預約" : "收回");
    if (!ok) return;
    try {
      await api("DELETE", `/chat/broadcast/${b.id}`);
      flashText(sched ? "已取消預約" : "已收回，正在從每位會員的聊天室刪掉，大約 1 分鐘內完成");
      await load();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  if (!info) return <Screen noPull>{error ? <ErrorView message={error} onRetry={() => void load()} /> : <LoadingView />}</Screen>;
  /** 每一類的選項（名稱＋人數）。中心、獎銜用中央清單；培訓系統、加入年份用會員實際有的。 */
  const optionsOf = (k: Key): Opt[] => {
    const counts: Record<string, number> = info[k] ?? {};
    if (k === "ranks") return (rankList.data ?? []).map((r) => ({ name: r.name, n: counts[r.name] ?? 0 }));
    if (k === "centers") {
      const names = centerList.data ?? [];
      return names.map((x) => ({ name: x, n: counts[x] ?? 0 })).sort((a, b) => b.n - a.n || names.indexOf(a.name) - names.indexOf(b.name));
    }
    if (k === "idents") return Object.keys(CHAT_BC_IDENTS).map((x) => ({ name: x, n: counts[x] ?? 0 }));
    if (k === "duties") return Object.keys(CHAT_BC_DUTIES).map((x) => ({ name: x, n: counts[x] ?? 0 }));
    if (k === "years") return Object.keys(counts).sort((a, b) => b.localeCompare(a)).map((x) => ({ name: `${x}`, n: counts[x] ?? 0 }));
    return Object.keys(counts).sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0)).map((x) => ({ name: x, n: counts[x] ?? 0 }));
  };
  const hasContent = !!text.trim() || atts.length > 0;
  const ready = hasContent && !!n && !busy && (when === "now" || !!sendAt);
  const asSec = info.asSec !== false;
  /** 職務名單只有超級管理員讀得到：讀不到時那一列維持顯示、灰色不能按，小字說明（不能用的功能不隱藏）。 */
  const offWhy = (k: Key) => (k === "duties" && !info.duties ? "職務名單只有超級管理員讀得到，所以你不能用職務篩選" : "");
  const kind = open ? KINDS.find((k) => k.key === open)! : null;
  return (
    <>
      <Screen noPull>
        <Text style={{ ...type.callout, color: c.textMuted }}>{asSec ? `用「${CHAT_SECRETARY_NAME}」的身分，把同一則訊息發到每位會員和總部的對話裡。` : "用你自己的身分，把同一則訊息發到每位會員和你的對話裡（對方回覆就是回給你）。"}按下發送後，會員打開 App 就看得到，有開通知的手機會收到推播。目前已註冊 {info.total} 位會員。</Text>
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          placeholder="要發給大家的訊息"
          placeholderTextColor={c.textMuted}
          accessibilityLabel="群發訊息內容"
          style={{ ...type.body, color: c.text, minHeight: 120, textAlignVertical: "top", borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space.md, backgroundColor: c.surface }}
        />
        {/* 附件：和聊天室同一個「＋」（照片、影片、檔案、我的雲端、我的上台、課程教材、好友名片）；接在文字後面一則一則送。 */}
        <View style={{ gap: space.sm }}>
          <Button variant="secondary" icon="add" label={atts.length ? `再加附件（已加 ${atts.length} 個）` : "加附件"} onPress={plus.open} fullWidth />
          {atts.length ? null : <Text style={{ ...type.callout, color: c.textMuted }}>可以加照片、影片、檔案、我的雲端、我的上台、課程教材、好友名片（和聊天室的「＋」一樣），會接在文字後面一則一則送出。</Text>}
          {atts.map((a) => (
            <View key={a.key} style={{ flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 48, paddingLeft: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
              <Icon name={ATT_ICON[a.kind] ?? "document-outline"} size={22} color={c.textMuted} />
              <Text numberOfLines={1} style={{ ...type.body, flex: 1, color: c.text }}>{ATT_NAME[a.kind] ?? "附件"}：{a.body.replace(/\s+/g, " ")}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`拿掉這個附件：${a.body}`} onPress={() => setAtts((old) => old.filter((x) => x.key !== a.key))} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
                <Icon name="close-circle" size={22} color={c.textMuted} />
              </Pressable>
            </View>
          ))}
        </View>
        <SegmentTabs<Who> options={[{ key: "all", label: "全體會員" }, { key: "pick", label: "篩選條件" }]} value={who} onChange={setWho} />
        {who === "pick" ? (
          <View style={{ gap: space.sm }}>
            {KINDS.map((k) => {
              const v = sel[k.key];
              const off = offWhy(k.key);
              const shown = v.map((x) => nameOf(k.key, x)).join("、");
              return (
                <View key={k.key} style={{ gap: 4 }}>
                  <Pressable disabled={!!off} accessibilityRole="button" accessibilityState={{ disabled: !!off }} accessibilityLabel={`${k.title}：${v.length ? shown : "不限"}`} onPress={() => setOpen(k.key)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: v.length ? 2 : 1, borderColor: v.length ? c.accent : c.border, backgroundColor: pressed ? c.border : v.length ? c.accentSoft : c.surface, opacity: off ? 0.45 : 1 })}>
                    <Icon name={k.icon} size={22} color={v.length ? c.accentText : c.textMuted} />
                    <Text style={{ ...type.headline, color: c.text, width: 76 }}>{k.title}</Text>
                    <Text numberOfLines={1} style={{ ...type.body, flex: 1, color: v.length ? c.text : c.textMuted }}>{v.length ? shown : "不限"}</Text>
                    {v.length ? (
                      <Pressable accessibilityRole="button" accessibilityLabel={`清除${k.title}`} hitSlop={10} onPress={() => setSel({ ...sel, [k.key]: [] })}>
                        <Icon name="close-circle" size={22} color={c.textMuted} />
                      </Pressable>
                    ) : (
                      <Icon name="chevron-forward" size={20} color={c.textMuted} />
                    )}
                  </Pressable>
                  {off ? <Text style={{ ...type.callout, color: c.textMuted }}>{off}</Text> : null}
                </View>
              );
            })}
            <Text style={{ ...type.callout, color: c.textMuted }}>同一類選好幾個＝符合其中一個就收到；不同類都有選＝每一類都要符合（例如「新竹中心」＋「鑽石以上」＝新竹中心的鑽石以上）。每一類的「全部」＝這一類有填資料的人（例如職務選全部＝所有有職務的人）。</Text>
          </View>
        ) : null}
        <SegmentTabs<When> options={[{ key: "now", label: "馬上發送" }, { key: "later", label: "預約時間" }]} value={when} onChange={setWhen} />
        {when === "later" ? (
          <View style={{ gap: space.sm }}>
            <DateSelect value={day} onChange={setDay} clearable={false} />
            <View style={{ flexDirection: "row", gap: space.sm }}>
              <View style={{ flex: 1 }}><Select label="幾點" value={hour} options={HOURS} onChange={setHour} /></View>
              <View style={{ flex: 1 }}><Select label="幾分" value={minute} options={MINUTES} onChange={setMinute} /></View>
            </View>
            <Text style={{ ...type.callout, color: c.textMuted }}>{sendAt ? `會在 ${dateTime(sendAt)}（你這裡的時間）發出。` : day ? "預約的時間要選在現在之後。" : "請先選日期。"}時間到之前可以修改文字或取消。</Text>
          </View>
        ) : null}
        <View style={{ gap: space.sm }}>
          <Button label={busy ? "處理中…" : n == null ? "計算人數中…" : who === "pick" && !picked ? "請先選篩選條件" : `${when === "later" ? "預約發送" : "發送"}給 ${n} 位`} disabled={!ready} onPress={() => void send()} fullWidth />
          <Button variant="secondary" icon="eye-outline" label="先傳給自己看" disabled={!asSec || !hasContent || busy} onPress={() => void test()} fullWidth />
          <Text style={{ ...type.callout, color: c.textMuted }}>{asSec ? "「先傳給自己看」會把同樣的內容傳進你自己和總部的對話，並推播到你的手機；看到的樣子就是會員會看到的樣子，不算一次群發。" : "用自己的身分群發時沒有「先傳給自己看」（不能和自己聊天）。"}</Text>
        </View>
        {info.list.length ? (
          <View style={{ gap: space.sm }}>
            <Text style={{ ...type.headline, color: c.text }}>最近的群發</Text>
            {info.list.map((b) => <BroadcastRow key={b.id} b={b} onEdit={() => setEdit({ b, text: b.body, busy: false })} onErase={() => void erase(b)} onHide={() => void hide(b)} />)}
          </View>
        ) : null}
      </Screen>
      {kind ? <PickSheet kind={kind.key} title={kind.title} options={optionsOf(kind.key)} value={sel[kind.key]} ladder={kind.key === "ranks"} search={kind.key === "centers" || kind.key === "ranks"} onChange={(v) => setSel({ ...sel, [kind.key]: v })} onClose={() => setOpen(null)} /> : null}
      {plus.node}
      {edit ? (
        <EditSheet title="修改群發文字" onClose={() => setEdit(null)} onSave={() => void saveEdit()} dirty={edit.text.trim() !== edit.b.body} busy={edit.busy}>
          <View style={{ padding: space.lg, gap: space.sm }}>
            <TextInput value={edit.text} onChangeText={(t) => setEdit({ ...edit, text: t })} multiline accessibilityLabel="群發訊息內容" style={{ ...type.body, color: c.text, minHeight: 140, textAlignVertical: "top", borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space.md, backgroundColor: c.surface }} />
            <Text style={{ ...type.callout, color: c.textMuted }}>只能改文字（附件不能換）。改了之後，所有會員下次打開 App 看到的就是新內容，不會再推播一次。</Text>
          </View>
        </EditSheet>
      ) : null}
    </>
  );
}

type Opt = { name: string; n: number };

/**
 * 選一類條件的上拉面板：最上面搜尋框（中心、獎銜），清單依人數多的排前面（中心）／依獎銜高低（獎銜），0 人的灰色不能按。
 * 獎銜每一列右邊有「以上」：一次選這一階和更高的全部（例如「鑽石以上」）。按了就生效，面板下方「完成」收起。
 */
function PickSheet({ kind, title, options, value, ladder, search, onChange, onClose }: { kind: Key; title: string; options: Opt[]; value: string[]; ladder: boolean; search: boolean; onChange: (v: string[]) => void; onClose: () => void }) {
  const { c } = useTheme();
  const [q, setQ] = useState("");
  const list = q.trim() ? options.filter((o) => nameOf(kind, o.name).toLowerCase().includes(q.trim().toLowerCase())) : options;
  // 「全部」（杜杜龍 2026-12-22）：按了之後其他選項反灰不能勾；再按一次取消。
  const allOn = value.includes(CHAT_BC_ALL);
  const allN = options.reduce((a, o) => a + o.n, 0);
  const toggle = (k: string) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  const andUp = (i: number) => onChange(options.slice(i).filter((o) => o.n > 0).map((o) => o.name));
  return (
    <BottomSheet onClose={onClose}>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm, gap: space.sm }}>
        <Text style={{ ...type.headline, color: c.text }}>{title}（可複選）</Text>
        {search ? (
          <TextInput value={q} onChangeText={setQ} placeholder={`搜尋${title}`} placeholderTextColor={c.textMuted} accessibilityLabel={`搜尋${title}`} style={{ ...type.body, color: c.text, height: 44, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingHorizontal: space.md, backgroundColor: c.surface }} />
        ) : null}
      </View>
      <SheetScroll>
        {!q.trim() ? (
          <SheetRow
            title="全部"
            subtitle="這一類有資料的人都收到"
            chevron={false}
            accessibilityLabel={`全部${allOn ? "，已選" : ""}`}
            leading={<Icon name={allOn ? "checkbox" : "square-outline"} size={24} color={allOn ? c.accent : c.textMuted} />}
            disabled={!allN}
            onPress={() => onChange(allOn ? [] : [CHAT_BC_ALL])}
          />
        ) : null}
        {list.length ? (
          list.map((o) => {
            const on = !allOn && value.includes(o.name);
            const idx = options.indexOf(o);
            return (
              <SheetRow
                key={o.name}
                title={nameOf(kind, o.name)}
                subtitle={`${o.n} 位`}
                disabled={!o.n || allOn}
                chevron={false}
                accessibilityLabel={`${o.name} ${o.n} 位${on ? "，已選" : ""}`}
                leading={<Icon name={on ? "checkbox" : "square-outline"} size={24} color={on ? c.accent : c.textMuted} />}
                right={ladder && o.n && !allOn ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={`選${o.name}以上`} onPress={() => andUp(idx)} hitSlop={6} style={{ paddingHorizontal: 12, height: 34, borderRadius: 17, borderWidth: 1, borderColor: c.accent, justifyContent: "center" }}>
                    <Text style={{ ...type.callout, color: c.accentText, fontWeight: "700" }}>以上</Text>
                  </Pressable>
                ) : undefined}
                onPress={() => toggle(o.name)}
              />
            );
          })
        ) : (
          <Text style={{ ...type.body, color: c.textMuted, padding: space.lg }}>{q ? "找不到符合的項目" : "目前沒有會員有這項資料"}</Text>
        )}
      </SheetScroll>
      <View style={{ flexDirection: "row", gap: space.md, padding: space.lg }}>
        <View style={{ flex: 1 }}><Button variant="cancel" label="清除" onPress={() => onChange([])} fullWidth /></View>
        <View style={{ flex: 1 }}><Button label={allOn ? "完成（全部）" : value.length ? `完成（${value.length}）` : "完成"} onPress={onClose} fullWidth /></View>
      </View>
    </BottomSheet>
  );
}

/**
 * 一次群發的紀錄。新做法（v2）顯示對象人數、已讀人數、推播送到幾台；預約中的顯示預約時間。
 * 右下角「修改」（只有有文字的才能改）、「收回」（預約中的＝取消預約）；已收回的紀錄保留，同一顆變成「刪除」；不能用的按鈕維持顯示、灰色。
 */
function BroadcastRow({ b, onEdit, onErase, onHide }: { b: ChatBroadcastRow; onEdit: () => void; onErase: () => void; onHide: () => void }) {
  const { c } = useTheme();
  const all = [...b.centers.map((x) => nameOf("centers", x)), ...b.ranks.map((x) => nameOf("ranks", x)), ...(b.systems ?? []).map((x) => nameOf("systems", x)), ...(b.years ?? []).map((y) => (y === CHAT_BC_ALL ? "有填加入年份" : `${y}年加入`)), ...(b.duties ?? []).map((x) => (x === CHAT_BC_ALL ? "有職務的人" : nameOf("duties", x))), ...(b.idents ?? []).map((x) => nameOf("idents", x))];
  const who = all.length ? all.join("、") : "全體會員";
  const sched = b.state === "sched";
  const erased = b.state === "erased";
  /** 預約中就取消、從來沒發出去的。 */
  const cancelled = erased && !!b.sendAt && !b.liveAt;
  const v2 = b.v >= 2;
  const stat = cancelled ? `原訂 ${dateTime(b.sendAt)} 發出・對象 ${b.total} 位` : sched ? `預約 ${dateTime(b.sendAt)} 發出・對象 ${b.total} 位` : v2 ? `${dateTime(b.liveAt || b.createdAt)}・對象 ${b.total} 位・已讀 ${b.readN} 位・推播送到 ${b.pushN} 台` : `${dateTime(b.createdAt)}・已送出 ${Math.min(b.sent, b.total)} 位`;
  const preview = b.body || (b.parts[0] ? `（${ATT_NAME[b.parts[0].kind] ?? "附件"}）${b.parts[0].body}` : "");
  return (
    <View style={{ borderWidth: 1, borderColor: sched ? c.accent : c.border, borderRadius: radius.md, padding: space.md, gap: 4 }}>
      {erased ? <Text style={{ ...type.callout, color: c.danger, fontWeight: "700" }}>{cancelled ? "已取消預約" : b.sweeping ? "已收回（正在從會員的聊天室清除…）" : "已收回，會員的聊天室都清乾淨了"}</Text> : null}
      <Text numberOfLines={2} style={{ ...type.body, color: erased ? c.textMuted : c.text }}>{preview}</Text>
      <Text style={{ ...type.callout, color: c.textMuted }}>
        {stat}・{who}・{b.byName}{b.parts.length ? `・附件 ${b.parts.length} 個` : ""}{b.editedAt ? "・已修改" : ""}
      </Text>
      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: space.sm, paddingTop: 4 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="修改這次群發的文字" accessibilityState={{ disabled: !b.body || erased }} disabled={!b.body || erased} onPress={onEdit} style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: c.border, alignItems: "center", justifyContent: "center", opacity: b.body && !erased ? 1 : 0.4 }}>
          <Text style={{ ...type.callout, color: c.text, fontWeight: "700" }}>修改</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={erased ? "從紀錄刪除這次群發" : sched ? "取消這次預約" : "收回這次群發"} onPress={erased ? onHide : onErase} style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: c.danger, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ ...type.callout, color: c.danger, fontWeight: "700" }}>{erased ? "刪除" : sched ? "取消預約" : "收回"}</Text>
        </Pressable>
      </View>
    </View>
  );
}
