/** 短影音推薦後台的子畫面之一（杜杜龍 2026-12-22）：調整一色、改一色的內容、挑標籤、試滑、擋掉的影片、修改紀錄。 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { api, blockedBy, giveWay, maxOf, planOf, REC_COLORS, REC_STEPS, REC_TAG_KINDS, REC_WHO, setWant, tagKind, type RecTagKind, type RecTry, type RecTryItem, type RecWho } from "@/api/client";
import { Btn, Head, Ico, IconBtn, inkOn, Layer, Panel, SearchBox, T, Tag, usePal, useShape } from "@/features/skin/kit";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { ErrorView, LoadingView } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { Swatch, VideoRow, WhoTabs } from "./parts";
import { whenText, type Studio } from "./use-studio";

export type View_ =
  | { k: "pick"; into?: string }
  | { k: "edit"; id: string }
  | { k: "kw" }
  | { k: "word"; w: string }
  | { k: "addword"; w?: string }
  | { k: "videos"; tag?: string }
  | { k: "video"; id: string }
  | { k: "try" }
  | { k: "blocked"; who: RecWho }
  | { k: "log" };
export type Go = (v: View_) => void;
type P = { s: Studio; go: Go; onClose: () => void };

/** 按住不放會一直加減。 */
function Step({ icon, label, onStep, dark, disabled }: { icon: "add" | "remove"; label: string; onStep: () => void; dark?: boolean; disabled?: boolean }) {
  const p = usePal();
  const fn = useRef(onStep);
  fn.current = onStep;
  const t = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => {
    if (t.current) clearInterval(t.current);
    t.current = null;
  };
  useEffect(() => stop, []);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onStep} onLongPress={() => (stop(), (t.current = setInterval(() => fn.current(), 90)))} delayLongPress={350} onPressOut={stop} style={({ pressed }) => [{ width: 78, height: 78, borderRadius: 39, alignItems: "center", justifyContent: "center", backgroundColor: dark ? p.ink : p.soft, userSelect: "none" } as object, disabled && { opacity: 0.35 }, pressed && { transform: [{ scale: 0.95 }] }]}>
      <Ico name={icon} size={34} color={dark ? p.onInk : p.ink} />
    </Pressable>
  );
}

/** 調整一色：加減、快速倍數、位置是誰讓的。格子在後面同步變化。 */
export function AdjustPanel({ s, id, go, onClose }: { s: Studio; id: string; go: Go; onClose: () => void }) {
  const p = usePal();
  const { tag: r } = useShape();
  const row = s.plans[s.who].rows.find((x) => x.group.id === id);
  if (!row) return null;
  const g = row.group;
  const max = maxOf(s.doc, s.who, s.videos, id);
  const step = (by: number) =>
    s.change((d) => {
      const now = planOf(d, s.who, s.videos, false).rows.find((x) => x.group.id === id)!.n;
      return setWant(d, s.who, id, { n: Math.max(0, Math.min(maxOf(d, s.who, s.videos, id), now + by)) });
    });
  const way = giveWay(s.doc, s.who, s.videos, id);
  // 這一色有影片、也沒設成不出現，卻是 0：影片同時有別的「不出現」標籤。
  const stuck = row.n === 0 && !row.off && row.videos > 0 && s.plans[s.who].blocked > 0 ? s.videos.filter((v) => s.groupOfTags(v.tags).id === id).map((v) => blockedBy(s.doc, s.who, v.tags)).find(Boolean) : null;
  const note = !row.videos
    ? "這一色目前沒有影片"
    : stuck
      ? `這些影片同時算「${stuck.name}」，那一色對這種身分不出現，所以排不進來`
      : row.off
        ? `有這些標籤的影片都不會出現，共 ${s.plans[s.who].blocked} 支被擋掉`
        : way
          ? way.dir === "from"
            ? `多出來的位置，由${way.names.map((n) => `「${n}」`).join("和")}自動讓出`
            : `空出來的位置，自動分給${way.names.map((n) => `「${n}」`).join("和")}`
          : "和平常一樣，沒有動到別的";
  return (
    <Panel onClose={onClose}>
      <View style={{ alignSelf: "center", width: 44, height: 5, borderRadius: 3, backgroundColor: p.line }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Swatch color={g.color} off={row.off} size={28} />
        <T size={22} w="800" lines={1} style={{ flex: 1, minWidth: 0 }}>
          {g.name}
        </T>
        <T size={15} color={p.sub}>{row.videos} 支影片</T>
        {id !== "oth" ? <IconBtn name="create-outline" label="改名字、標籤、順序" onPress={() => go({ k: "edit", id })} size={44} /> : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Step icon="remove" label="少一支" onStep={() => step(-1)} disabled={row.n <= 0} />
        <View style={{ alignItems: "center", flex: 1 }}>
          <T size={66} w="800" center style={{ lineHeight: 72, fontVariant: ["tabular-nums"] }}>{row.n}</T>
          <T size={14} color={p.sub} center>每 100 支出現幾支・平常 {row.base}</T>
        </View>
        <Step icon="add" label="多一支" onStep={() => step(1)} dark disabled={row.n >= max || !row.videos || !!stuck} />
      </View>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {REC_STEPS.map((x) => {
          const d = setWant(s.doc, s.who, id, { x: x.x });
          const n = planOf(d, s.who, s.videos, false).rows.find((q) => q.group.id === id)!.n;
          const w = s.doc.set[s.who][id];
          const on = w ? "x" in w && w.x === x.x : x.x === 1;
          const fg = on ? inkOn(g.color) : p.ink;
          return (
            <Pressable key={x.x} accessibilityRole="button" accessibilityLabel={`${x.label}，${n} 支`} aria-pressed={on} onPress={() => s.want(id, { x: x.x })} style={{ flex: 1, minHeight: 60, borderRadius: r, alignItems: "center", justifyContent: "center", backgroundColor: on ? g.color : p.soft2 }}>
              <T size={13} w="700" color={fg} lines={1}>{x.label}</T>
              <T size={17} w="800" color={fg}>{n}</T>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", gap: 8, minHeight: 44 }}>
        <Ico name="swap-horizontal" size={18} color={p.sub} />
        <T size={15} color={p.sub} style={{ flex: 1 }}>{note}</T>
      </View>
      <Btn label="好了" onPress={onClose} />
    </Panel>
  );
}

/** 改一色：名字、顏色、包含哪些標籤、先後順序、移除。 */
export function EditGroup({ s, id, go, onClose }: P & { id: string }) {
  const p = usePal();
  const { tag: r } = useShape();
  const g = s.doc.groups.find((x) => x.id === id);
  const at = s.doc.groups.findIndex((x) => x.id === id);
  if (!g) return null;
  return (
    <Layer title="改這一色" onClose={onClose} foot={<Btn label="好了" onPress={onClose} />}>
      <Head title="名字" />
      <TextInput {...NO_AUTOFILL} defaultValue={g.name} maxLength={20} accessibilityLabel="這一色的名字" onChangeText={(t) => t.trim() && s.editGroup(id, { name: t.trim() })} style={{ minHeight: 54, borderRadius: r, backgroundColor: p.soft, color: p.ink, fontSize: 18, fontWeight: "700", paddingHorizontal: 16 }} />
      <Head title="顏色" />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {REC_COLORS.map((c, i) => (
          <Pressable key={c} accessibilityRole="button" accessibilityLabel={`顏色 ${i + 1}`} aria-pressed={c === g.color} onPress={() => s.editGroup(id, { color: c })} style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: c, alignItems: "center", justifyContent: "center" }}>
            {c === g.color ? <Ico name="checkmark" size={26} color={inkOn(c)} /> : null}
          </Pressable>
        ))}
      </View>
      <Head title="包含的標籤" note={`${g.tags.length} 個`} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {g.tags.map((t) => (
          <Pressable key={t} accessibilityRole="button" accessibilityLabel={`拿掉 ${s.label(t)}`} disabled={g.tags.length < 2} onPress={() => s.editGroup(id, { tags: g.tags.filter((x) => x !== t) })} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, borderRadius: r, borderWidth: 1.5, borderColor: p.line, backgroundColor: p.card, paddingHorizontal: 14 }}>
            <T size={16} w="700">{s.label(t)}</T>
            <T size={13} color={p.faint}>{REC_TAG_KINDS.find((k) => k.key === tagKind(t))?.label ?? ""}</T>
            {g.tags.length > 1 ? <Ico name="close" size={18} color={p.sub} /> : null}
          </Pressable>
        ))}
        <Btn small label="加標籤" icon="add" onPress={() => go({ k: "pick", into: id })} />
      </View>
      <Head title="先後順序" note={`第 ${at + 1} 個`} />
      <T size={15} color={p.sub}>一支影片同時符合兩色時，算排在前面的那一色。</T>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Btn small flex={1} kind="soft" icon="arrow-up" label="往前" disabled={at <= 0} onPress={() => s.moveGroup(id, -1)} />
        <Btn small flex={1} kind="soft" icon="arrow-down" label="往後" disabled={at >= s.doc.groups.length - 1} onPress={() => s.moveGroup(id, 1)} />
      </View>
      <View style={{ height: 8 }} />
      <Btn kind="bad" icon="trash-outline" label="移除這一色" onPress={() => (s.removeGroup(id), flashText("已移除，影片會回到別的顏色；還沒儲存"), onClose())} />
    </Layer>
  );
}

/** 挑標籤，自己分一色（或把標籤放進某一色）。 */
export function PickTags({ s, into, onClose, onMade }: P & { into?: string; onMade: (id: string) => void }) {
  const p = usePal();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const target = into ? s.doc.groups.find((g) => g.id === into) : undefined;
  const [on, setOn] = useState<string[]>([]);
  const has = new Set(target?.tags ?? []);
  const key = q.trim().toLowerCase();
  const list = s.tags.filter((t) => !has.has(t.key) && (!key || t.label.toLowerCase().includes(key)));
  const own = (k: string) => s.doc.groups.find((g) => g.tags.includes(k))?.color;
  const count = useMemo(() => s.videos.filter((v) => v.tags.some((t) => on.includes(t))).length, [s.videos, on]);
  const flip = (k: string) => setOn((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));
  const done = () => {
    if (target) {
      s.editGroup(target.id, { tags: [...target.tags, ...on] });
      return onClose();
    }
    const id = s.addGroup(on);
    if (id) onMade(id);
  };
  return (
    <Layer title={target ? `放進「${target.name}」` : "挑標籤，自己分一色"} icon="close" onClose={onClose} foot={<Btn kind="blue" label={on.length ? (target ? `放進去（${on.length} 個）` : on.length > 1 ? `把這 ${on.length} 個合成一色` : `「${s.label(on[0]!)}」自己一色`) : "點下面的標籤來挑"} disabled={!on.length} onPress={done} />}>
      <SearchBox value={q} onChange={setQ} placeholder="找品牌、分類、系列、關鍵字" />
      {on.length ? <T size={15} color={p.sub}>共 {count} 支影片。算進這一色之後，會從原本的顏色搬過來。</T> : null}
      {REC_TAG_KINDS.map(({ key: k, label }) => {
        const all = list.filter((t) => tagKind(t.key) === (k as RecTagKind));
        if (!all.length) return k === "kw" && !key ? <Head key={k} title="關鍵字" note="AI 還在讀，等一下就有" /> : null;
        const top = k === "kw" ? 14 : 8;
        const show = open[k] || key ? all.slice(0, 200) : all.filter((t, i) => i < top || on.includes(t.key));
        return (
          <View key={k} style={{ gap: 10 }}>
            <Head title={label} note={k === "kw" ? "AI 從標題與逐字稿整理" : `${all.length} 個`} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {show.map((t) => <Tag key={t.key} label={t.label} count={t.count} on={on.includes(t.key)} dot={own(t.key)} onPress={() => flip(t.key)} />)}
              {show.length < all.length ? <Tag label={k === "kw" ? "全部關鍵字" : `更多 ${all.length - show.length} 個`} onPress={() => setOpen((x) => ({ ...x, [k]: true }))} /> : null}
            </View>
          </View>
        );
      })}
      {key && !list.length ? <T size={16} color={p.sub} center>找不到「{q.trim()}」這個標籤</T> : null}
    </Layer>
  );
}

/** 試滑看看：照草稿真的排 100 支，每支都寫為什麼出現。 */
export function TryFeed({ s, go, onClose }: P) {
  const p = usePal();
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const [items, setItems] = useState<RecTryItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [n, setN] = useState(20);
  const docKey = JSON.stringify(s.doc);
  useEffect(() => {
    let off = false;
    setItems(null);
    setErr(null);
    setN(20);
    api<RecTry>("POST", "/admin/reels-rec/try", { doc: s.doc, who: s.who, seed })
      .then((r) => !off && setItems(r.items))
      .catch((e: Error) => !off && setErr(e.message));
    return () => void (off = true);
  }, [docKey, s.who, seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const blocked = s.plans[s.who].blocked;
  return (
    <Layer
      title="試滑看看"
      icon="close"
      onClose={onClose}
      right={<Btn small kind="soft" icon="shuffle" label="換一批" onPress={() => setSeed((x) => x + 1)} />}
      foot={blocked ? (
        <Pressable accessibilityRole="button" onPress={() => go({ k: "blocked", who: s.who })} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 58, borderRadius: 18, backgroundColor: p.badBg, paddingHorizontal: 18 }}>
          <Ico name="eye-off" color={p.bad} />
          <T size={17} w="800" color={p.bad} lines={1} style={{ flex: 1 }}>擋掉 {blocked} 支影片</T>
          <T size={16} w="800" color={p.bad}>看清單</T>
        </Pressable>
      ) : undefined}
    >
      <WhoTabs who={s.who} onPick={s.setWho} />
      {s.dirty ? <T size={14} color={p.sub}>用的是你還沒儲存的設定，還沒影響到任何人。</T> : null}
      {err ? <ErrorView message={err} onRetry={() => setSeed((x) => x + 1)} /> : !items ? <LoadingView /> : (
        <>
          <View>
            <View style={{ flexDirection: "row", gap: 1.5, height: 44 }}>
              {items.map((x) => <View key={x.id} style={{ flex: 1, borderRadius: 2, backgroundColor: s.groupById(x.group).color }} />)}
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}>
              <T size={13} color={p.sub}>第 1 支</T>
              <T size={13} color={p.sub}>第 {items.length} 支</T>
            </View>
          </View>
          <View>
            {items.slice(0, n).map((x, i) => <VideoRow key={x.id} v={x} no={i + 1} group={s.groupById(x.group)} note={x.why} onPress={() => go({ k: "video", id: x.id })} />)}
          </View>
          {items.length > n ? <Btn kind="soft" label="再往下滑 20 支" onPress={() => setN(n + 20)} /> : null}
        </>
      )}
    </Layer>
  );
}

/** 對這種身分完全不會出現的影片。 */
export function BlockedList({ s, who, go, onClose }: P & { who: RecWho }) {
  const p = usePal();
  const [q, setQ] = useState("");
  const [n, setN] = useState(40);
  const list = useMemo(() => s.videos.map((v) => ({ v, by: blockedBy(s.doc, who, v.tags) })).filter((x) => x.by), [s.videos, s.doc, who]);
  const key = q.trim().toLowerCase();
  const hit = key ? list.filter(({ v }) => `${v.t} ${v.c}`.toLowerCase().includes(key)) : list;
  const w = REC_WHO.find((x) => x.key === who)!;
  return (
    <Layer title={`${w.short}看不到的影片`} onClose={onClose}>
      <T size={15} color={p.sub}>這 {list.length} 支不會出現在{w.label}{who === "non" ? "和訪客" : ""}的短影音。要讓某一支出現，點進去改它的標籤。</T>
      <SearchBox value={q} onChange={setQ} placeholder="找影片名稱" />
      <View>{hit.slice(0, n).map(({ v, by }) => <VideoRow key={v.id} v={v} group={by!} note={`因為有「${by!.name}」的標籤`} onPress={() => go({ k: "video", id: v.id })} />)}</View>
      {hit.length > n ? <Btn kind="soft" label={`再看 40 支（還有 ${hit.length - n} 支）`} onPress={() => setN(n + 40)} /> : null}
    </Layer>
  );
}

/** 改過什麼：每次修改都留著，一鍵回到那個時間。 */
export function LogList({ s, onClose }: P) {
  const [busy, setBusy] = useState(0);
  const back = async (id: number) => {
    setBusy(id);
    await s.restore(id).catch((e: Error) => flashText(e.message));
    setBusy(0);
  };
  return (
    <Layer title="改過什麼" onClose={onClose}>
      <LogRows s={s} busy={busy} onBack={(id) => void back(id)} />
    </Layer>
  );
}
export function LogRows({ s, busy, onBack, max = 60, small }: { s: Studio; busy: number; onBack: (id: number) => void; max?: number; small?: boolean }) {
  const p = usePal();
  if (!s.log.length) return <T size={16} color={p.sub}>還沒有改過，現在用的是系統預設。</T>;
  return (
    <View>
      {s.log.slice(0, max).map((r, i) => (
        <View key={r.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: small ? 10 : 14, borderBottomWidth: 1, borderColor: p.line }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={13} color={p.sub}>{whenText(r.at)}{r.by ? `・${r.by}` : ""}</T>
            <T size={small ? 15 : 17} w="700">{r.text}</T>
          </View>
          {i === 0 ? <T size={14} w="700" color={p.faint}>目前使用</T> : <Btn small kind="soft" label="回到這裡" busy={busy === r.id} onPress={() => onBack(r.id)} />}
        </View>
      ))}
    </View>
  );
}
