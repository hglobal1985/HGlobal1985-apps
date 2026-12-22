import { dateTime } from "@/features/format";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { api, CHAT_SECRETARY_NAME, type ChatBroadcastInfo, type ChatBroadcastRow, type Rank } from "@/api/client";
import { useApi } from "@/state/session";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useTheme } from "@/theme/theme";
import { radius, space, type } from "@/theme/tokens";
import { Button, ErrorView, Icon, LoadingView, Screen, SegmentTabs } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { SheetRow } from "@/ui/sheet-row";
import type { IconName } from "@/ui/icon";
import { flashText } from "@/ui/flash-notice";

/**
 * 群發（杜杜龍 2026-12-18）：秘書用「寰宇總部祕書」身分；其他已設定中心職務的夥伴用自己的身分（聊天首頁右上角的群發圖示進來）。原本的說明：目前擔任秘書的會員，一鍵把同一則訊息用「寰宇總部祕書」的身分發給全體會員，
 * 或依中心、獎銜（可一鍵選「XX以上」）、培訓系統、加入年份篩選的會員（每一類一列，點開在上拉面板裡選）。訊息進到每個人和秘書的對話裡（永久保留、不能刪），
 * 後端分批在背景送完（core/chat-broadcast.ts），這一頁可以看進度。每位收件人一律推播到手機（杜杜龍 2026-12-18）。
 * 對象＝全部已註冊會員（在行動大學登入過的會員，不論有沒有打開過聊天）；獎銜、中心以中央會員資料為準。
 */
let draft = ""; // 離開時選「儲存後離開」：先把寫到一半的訊息留著，下次進來還在

type Who = "all" | "pick";
type Key = "centers" | "ranks" | "systems" | "years";
type Sel = Record<Key, string[]>;
const EMPTY: Sel = { centers: [], ranks: [], systems: [], years: [] };
/** 篩選條件的順序（杜杜龍 2026-12-18：中心最常用，排第一；每一類都是一列，點開才選，不用滑很久）。 */
const KINDS: { key: Key; title: string; icon: IconName }[] = [
  { key: "centers", title: "中心", icon: "business-outline" },
  { key: "ranks", title: "獎銜", icon: "ribbon-outline" },
  { key: "systems", title: "培訓系統", icon: "git-network-outline" },
  { key: "years", title: "加入年份", icon: "calendar-outline" },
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
    dirty: text.trim() !== "" && text !== draft,
    save: () => {
      draft = text;
      return true;
    },
    discard: () => {
      draft = "";
    },
  });
  const send = async () => {
    if (busy || !text.trim() || !n) return;
    setBusy(true);
    try {
      const r = await api<{ id: number; total: number }>("POST", "/chat/broadcast", { body: text, ...(who === "all" ? EMPTY : sel) });
      flashText(`已開始發送給 ${r.total} 位，下面可以看進度`);
      draft = "";
      setText("");
      await load();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!info) return <Screen noPull>{error ? <ErrorView message={error} onRetry={() => void load()} /> : <LoadingView />}</Screen>;
  /** 每一類的選項（名稱＋人數）。中心、獎銜用中央清單；培訓系統、加入年份用會員實際有的。 */
  const optionsOf = (k: Key): Opt[] => {
    const counts = info[k];
    if (k === "ranks") return (rankList.data ?? []).map((r) => ({ name: r.name, n: counts[r.name] ?? 0 }));
    if (k === "centers") {
      const names = centerList.data ?? [];
      return names.map((x) => ({ name: x, n: counts[x] ?? 0 })).sort((a, b) => b.n - a.n || names.indexOf(a.name) - names.indexOf(b.name));
    }
    if (k === "years") return Object.keys(counts).sort((a, b) => b.localeCompare(a)).map((x) => ({ name: `${x}`, n: counts[x] ?? 0 }));
    return Object.keys(counts).sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0)).map((x) => ({ name: x, n: counts[x] ?? 0 }));
  };
  const ready = !!text.trim() && !!n && !busy;
  const kind = open ? KINDS.find((k) => k.key === open)! : null;
  return (
    <>
      <Screen noPull>
        <Text style={{ ...type.callout, color: c.textMuted }}>{info.asSec === false ? "用你自己的身分，把同一則訊息發到每位會員和你的對話裡（對方回覆就是回給你；永久保留、不能收回）。" : `用「${CHAT_SECRETARY_NAME}」的身分，把同一則訊息發到每位會員和秘書的對話裡（永久保留、不能收回）。`}對象是全部已註冊的 {info.total} 位會員（沒打開過聊天的也收得到），每一位都會收到手機推播。</Text>
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          placeholder="要發給大家的訊息"
          placeholderTextColor={c.textMuted}
          accessibilityLabel="群發訊息內容"
          style={{ ...type.body, color: c.text, minHeight: 120, textAlignVertical: "top", borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space.md, backgroundColor: c.surface }}
        />
        <SegmentTabs<Who> options={[{ key: "all", label: "全體會員" }, { key: "pick", label: "篩選條件" }]} value={who} onChange={setWho} />
        {who === "pick" ? (
          <View style={{ gap: space.sm }}>
            {KINDS.map((k) => {
              const v = sel[k.key];
              return (
                <Pressable key={k.key} accessibilityRole="button" accessibilityLabel={`${k.title}：${v.length ? v.join("、") : "不限"}`} onPress={() => setOpen(k.key)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: v.length ? 2 : 1, borderColor: v.length ? c.accent : c.border, backgroundColor: pressed ? c.border : v.length ? c.accentSoft : c.surface })}>
                  <Icon name={k.icon} size={22} color={v.length ? c.accentText : c.textMuted} />
                  <Text style={{ ...type.headline, color: c.text, width: 76 }}>{k.title}</Text>
                  <Text numberOfLines={1} style={{ ...type.body, flex: 1, color: v.length ? c.text : c.textMuted }}>{v.length ? v.join("、") : "不限"}</Text>
                  {v.length ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={`清除${k.title}`} hitSlop={10} onPress={() => setSel({ ...sel, [k.key]: [] })}>
                      <Icon name="close-circle" size={22} color={c.textMuted} />
                    </Pressable>
                  ) : (
                    <Icon name="chevron-forward" size={20} color={c.textMuted} />
                  )}
                </Pressable>
              );
            })}
            <Text style={{ ...type.callout, color: c.textMuted }}>同一類選好幾個＝符合其中一個就收到；不同類都有選＝每一類都要符合（例如「新竹中心」＋「鑽石以上」＝新竹中心的鑽石以上）。</Text>
          </View>
        ) : null}
        <Button label={busy ? "發送中…" : n == null ? "計算人數中…" : who === "pick" && !picked ? "請先選篩選條件" : `發送給 ${n} 位`} disabled={!ready} onPress={() => void send()} fullWidth />
        {info.list.length ? (
          <View style={{ gap: space.sm }}>
            <Text style={{ ...type.headline, color: c.text }}>最近的群發</Text>
            {info.list.map((b) => <BroadcastRow key={b.id} b={b} />)}
          </View>
        ) : null}
      </Screen>
      {kind ? <PickSheet title={kind.title} options={optionsOf(kind.key)} value={sel[kind.key]} ladder={kind.key === "ranks"} search={kind.key === "centers" || kind.key === "ranks"} onChange={(v) => setSel({ ...sel, [kind.key]: v })} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

type Opt = { name: string; n: number };

/**
 * 選一類條件的上拉面板：最上面搜尋框（中心、獎銜），清單依人數多的排前面（中心）／依獎銜高低（獎銜），0 人的灰色不能按。
 * 獎銜每一列右邊有「以上」：一次選這一階和更高的全部（例如「鑽石以上」）。按了就生效，面板下方「完成」收起。
 */
function PickSheet({ title, options, value, ladder, search, onChange, onClose }: { title: string; options: Opt[]; value: string[]; ladder: boolean; search: boolean; onChange: (v: string[]) => void; onClose: () => void }) {
  const { c } = useTheme();
  const [q, setQ] = useState("");
  const list = q.trim() ? options.filter((o) => o.name.toLowerCase().includes(q.trim().toLowerCase())) : options;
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
        {list.length ? (
          list.map((o) => {
            const on = value.includes(o.name);
            const idx = options.indexOf(o);
            return (
              <SheetRow
                key={o.name}
                title={o.name}
                subtitle={`${o.n} 位`}
                disabled={!o.n}
                chevron={false}
                accessibilityLabel={`${o.name} ${o.n} 位${on ? "，已選" : ""}`}
                leading={<Icon name={on ? "checkbox" : "square-outline"} size={24} color={on ? c.accent : c.textMuted} />}
                right={ladder && o.n ? (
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
        <View style={{ flex: 1 }}><Button label={value.length ? `完成（${value.length}）` : "完成"} onPress={onClose} fullWidth /></View>
      </View>
    </BottomSheet>
  );
}

function BroadcastRow({ b }: { b: ChatBroadcastRow }) {
  const { c } = useTheme();
  const all = [...b.centers, ...b.ranks, ...(b.systems ?? []), ...(b.years ?? []).map((y) => `${y}年加入`)];
  const who = all.length ? all.join("、") : "全體會員";
  return (
    <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space.md, gap: 4 }}>
      <Text numberOfLines={2} style={{ ...type.body, color: c.text }}>{b.body}</Text>
      <Text style={{ ...type.callout, color: c.textMuted }}>
        {dateTime(b.createdAt)}・{who}・{b.status === "done" ? `已送出 ${b.sent} 位` : `發送中 ${b.sent}／${b.total}`}・{b.byName}
      </Text>
    </View>
  );
}
