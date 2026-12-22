/** 短影音推薦後台的子畫面之二（杜杜龍 2026-12-22）：關鍵字字典、手動加關鍵字、影片標籤清單、單支影片的標籤。 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { api, blockedBy, cleanKw, REC_WHO, tagKind, type KwBook, type KwProgress, type KwWord, type RecVideoDetail } from "@/api/client";
import { Btn, Card, Head, Ico, Layer, Marked, Meter, SearchBox, T, Tag, Toggle, usePal, useShape } from "@/features/skin/kit";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useApi } from "@/state/session";
import { ErrorView, LoadingView } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { Swatch, Thumb, VideoRow } from "./parts";
import { secText, type Studio } from "./use-studio";
import type { Go } from "./views";

type P = { s: Studio; go: Go; onClose: () => void };
/** 影片很少的詞自動收著、不用一個一個看（不打擾）；這麼多支以上才請杜杜龍看一眼。 */
const ASK_FROM = 3;

/** 一行輸入框＋按鈕（自己加關鍵字用）。 */
function AddBox({ placeholder, label, onAdd, value, onChange }: { placeholder: string; label: string; onAdd: () => void; value: string; onChange: (v: string) => void }) {
  const p = usePal();
  const { tag } = useShape();
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      <TextInput {...NO_AUTOFILL} value={value} onChangeText={onChange} onSubmitEditing={onAdd} placeholder={placeholder} placeholderTextColor={p.faint} accessibilityLabel={placeholder} returnKeyType="done" style={{ flex: 1, minWidth: 0, minHeight: 52, borderRadius: tag, backgroundColor: p.soft, color: p.ink, fontSize: 17, paddingHorizontal: 16 }} />
      <Btn label={label} disabled={!cleanKw(value)} onPress={onAdd} />
    </View>
  );
}

/** 關鍵字字典。頁面開著時，AI 會一批一批把還沒讀的影片讀完。 */
export function Keywords({ s, go, onClose }: P) {
  const p = usePal();
  const res = useApi<KwBook>("/admin/reels-kw");
  const [book, setBook] = useState<KwBook | null>(null);
  const [prog, setProg] = useState<KwProgress | null>(s.kw);
  const [stop, setStop] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [n, setN] = useState(30);
  const [seeOff, setSeeOff] = useState(false);
  const touched = useRef(false);
  const waiting = useRef(0);
  useEffect(() => {
    if (!res.data || waiting.current) return;
    setBook(res.data);
    setProg(res.data.progress);
    s.setKw(res.data.progress);
  }, [res.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // 有還沒讀的影片：開著這一頁就一直讀（正式站另外有背景排程，不開也會慢慢讀完）。
  const reload = res.reload;
  const ready = !!book;
  useEffect(() => {
    if (!ready) return;
    let off = false;
    void (async () => {
      let since = 0;
      while (!off) {
        const r = await api<{ did: number; stop: string | null }>("POST", "/admin/reels-kw/run").catch((e: Error) => ({ did: 0, stop: e.message }));
        if (off) return;
        if (r.did) {
          touched.current = true;
          since += r.did;
          setProg((x) => (x ? { ...x, done: Math.min(x.total, x.done + r.did), left: Math.max(0, x.left - r.did) } : x));
        }
        if (r.stop) return setStop(r.stop);
        if (!r.did || since >= 90) reload(), (since = 0);
        if (!r.did) return;
      }
    })();
    return () => void (off = true);
  }, [ready, reload]);

  const close = () => {
    if (touched.current) s.reload();
    onClose();
  };
  /** 先改畫面、再送出；全部送完才換成伺服器的版本（連按好幾個不會跳回去）。 */
  const act = useCallback(async (a: "on" | "off" | "into" | "split" | "all-on", word: string, to?: string) => {
    touched.current = true;
    waiting.current++;
    setBook((b) => b && ({ ...b, off: a === "off" ? [word, ...b.off] : b.off.filter((x) => x !== word), words: a === "all-on" ? b.words.map((w) => ({ ...w, status: "on" as const })) : a === "off" || a === "into" ? b.words.filter((w) => w.w !== word).map((w) => (a === "into" && w.w === to ? { ...w, also: [...w.also, word] } : w)) : b.words.map((w) => (w.w === word ? { ...w, status: "on" as const } : w)) }));
    try {
      const next = await api<KwBook>("PUT", "/admin/reels-kw", { act: a, word, to });
      if (waiting.current === 1) setBook(next);
    } catch (e) {
      flashText((e as Error).message);
      reload();
    } finally {
      waiting.current--;
    }
  }, [reload]);

  const words = book?.words ?? [];
  const ask = words.filter((w) => w.status === "new" && w.n >= ASK_FROM);
  const first = ask[0];
  const key = q.trim().toLowerCase();
  const used = words.filter((w) => (key ? [w.w, ...w.also].some((x) => x.toLowerCase().includes(key)) : w !== first));
  const pct = prog?.total ? Math.floor((prog.done / prog.total) * 100) : 0;
  return (
    <Layer title="關鍵字" onClose={close} right={<Btn small kind="soft" icon="add" label="自己加" onPress={() => ((touched.current = true), go({ k: "addword" }))} />}>
      {prog ? (
        <Card bg={p.goodBg}>
          <T size={18} w="800">AI 讀過 {prog.done}／{prog.total} 支影片</T>
          <Meter pct={pct} color={p.go} track={p.card} />
          <T size={15} color={p.sub}>
            {stop ? `先停在這裡：${stop}` : prog.left > 0 ? "還在讀，先用標題抓；開著這一頁會比較快。" : `都讀過了。其中 ${prog.byTr} 支讀的是逐字稿，其他先看標題，等逐字稿做好會自動重讀。`}
          </T>
        </Card>
      ) : null}
      {res.error && !book ? <ErrorView message={res.error} onRetry={res.reload} /> : !book ? <LoadingView /> : (
        <>
          {first && !key ? (
            <>
              <Head title="等你看一眼" note={`還有 ${ask.length} 個`} right={ask.length > 1 ? <Btn small kind="soft" label="全部留用" onPress={() => void act("all-on", first.w)} /> : null} />
              <WordCard key={first.w} w={first} onAct={(a, to) => void act(a, first.w, to)} />
              <T size={14} color={p.sub}>不看也沒關係，AI 抓到的詞已經可以用了。</T>
            </>
          ) : null}
          <Head title="使用中" note={`${words.length} 個，依影片數`} />
          <SearchBox value={q} onChange={setQ} placeholder="找關鍵字" />
          <View>
            {used.slice(0, n).map((w) => (
              <Pressable key={w.w} accessibilityRole="button" accessibilityLabel={`${w.w}，${w.n} 支影片`} onPress={() => ((touched.current = true), go({ k: "word", w: w.w }))} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 62, borderBottomWidth: 1, borderColor: p.line }}>
                <View style={{ flex: 1, minWidth: 0, paddingVertical: 8 }}>
                  <T size={18} w="700">{w.w}</T>
                  {w.also.length ? <T size={14} color={p.sub}>也算：{w.also.join("、")}</T> : null}
                </View>
                <T size={15} color={p.sub}>{w.n} 支</T>
                <Ico name="ellipsis-horizontal" color={p.faint} />
              </Pressable>
            ))}
            {!used.length ? <T size={16} color={p.sub}>{key ? `沒有「${q.trim()}」這個關鍵字` : "還沒有關鍵字"}</T> : null}
          </View>
          {used.length > n ? <Btn kind="soft" label={`再看 60 個（還有 ${used.length - n} 個）`} onPress={() => setN(n + 60)} /> : null}
          {book.off.length ? (
            <>
              <Head title="不要的詞" note={`${book.off.length} 個`} right={<Btn small kind="soft" label={seeOff ? "收起" : "看看"} onPress={() => setSeeOff(!seeOff)} />} />
              {seeOff ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{book.off.map((w) => <Tag key={w} label={`${w}　放回來`} onPress={() => void act("on", w).then(reload)} />)}</View> : null}
            </>
          ) : null}
        </>
      )}
    </Layer>
  );
}

function WordCard({ w, onAct }: { w: KwWord; onAct: (a: "on" | "off" | "into", to?: string) => void }) {
  const p = usePal();
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <T size={30} w="800" style={{ flex: 1 }}>{w.w}</T>
        <T size={15} color={p.sub}>{w.n} 支影片</T>
      </View>
      {w.sample ? (
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <Thumb p={w.sample.p} w={116} />
          <Marked text={w.sample.quote ? `「${w.sample.quote}」` : w.sample.t} word={w.w} />
        </View>
      ) : null}
      {w.near ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Ico name="git-merge-outline" size={18} color={p.sub} />
          <T size={15} color={p.sub}>意思接近：{w.near}</T>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Btn flex={1} kind="bad" label="不要" onPress={() => onAct("off")} />
        {w.near ? <Btn flex={1.5} kind="soft" label={`併進${w.near}`} onPress={() => onAct("into", w.near!)} /> : null}
        <Btn flex={1} kind="go" label="留用" onPress={() => onAct("on")} />
      </View>
    </Card>
  );
}

/** 一個關鍵字：有哪些影片、併進別的詞、同義詞拆開、不要這個詞、自己一色。 */
export function WordPage({ s, w, go, onClose, onColor }: P & { w: string; onColor: (id: string) => void }) {
  const p = usePal();
  const res = useApi<KwBook>("/admin/reels-kw");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const word = res.data?.words.find((x) => x.w === w);
  const vids = s.videos.filter((v) => v.tags.includes(`kw:${w}`));
  const color = s.doc.groups.find((g) => g.tags.includes(`kw:${w}`));
  const run = async (act: string, body: { word: string; to?: string }, done: string, leave: boolean) => {
    setBusy(true);
    try {
      await api("PUT", "/admin/reels-kw", { act, ...body });
      flashText(done);
      s.reload();
      res.reload();
      if (leave) onClose();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const key = q.trim().toLowerCase();
  const near = (res.data?.words ?? []).filter((x) => x.w !== w && (key ? x.w.toLowerCase().includes(key) : [...w].some((c) => /[\u3400-\u9fff]/.test(c) && x.w.includes(c)))).slice(0, 12);
  return (
    <Layer title={w} onClose={onClose} right={<T size={15} color={p.sub}>{vids.length} 支影片</T>}>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {color ? <Btn flex={1} kind="soft" label={`在「${color.name}」這一色`} onPress={() => onColor(color.id)} /> : <Btn flex={1} kind="blue" icon="color-palette-outline" label="自己分一色" disabled={!vids.length} onPress={() => { const id = s.addGroup([`kw:${w}`]); if (id) onColor(id); }} />}
        <Btn kind="bad" label="不要這個詞" busy={busy} onPress={() => void run("off", { word: w }, `不再用「${w}」`, true)} />
      </View>
      {word?.also.length ? (
        <>
          <Head title="也算這個詞" />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{word.also.map((a) => <Tag key={a} label={`${a}　拆開`} onPress={() => void run("split", { word: a }, `「${a}」拆開了`, false)} />)}</View>
        </>
      ) : null}
      <Head title="併進意思一樣的詞" />
      <SearchBox value={q} onChange={setQ} placeholder="找另一個關鍵字" />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {near.map((x) => <Tag key={x.w} label={x.w} count={x.n} onPress={() => !busy && void run("into", { word: w, to: x.w }, `「${w}」併進「${x.w}」`, true)} />)}
        {!near.length ? <T size={15} color={p.sub}>{key ? "找不到這個詞" : "沒有看起來很像的詞，可以打字找"}</T> : null}
      </View>
      <Head title="哪些影片有這個詞" right={<Btn small kind="soft" icon="add" label="加影片" onPress={() => go({ k: "addword", w })} />} />
      <View>{vids.slice(0, 60).map((v) => <VideoRow key={v.id} v={v} group={s.groupOfTags(v.tags)} onPress={() => go({ k: "video", id: v.id })} />)}</View>
    </Layer>
  );
}

/** 自己加一個關鍵字，一次放到好幾支影片。 */
export function AddWord({ s, w, onClose }: P & { w?: string }) {
  const p = usePal();
  const [word, setWord] = useState(w ?? "");
  const [q, setQ] = useState("");
  const [on, setOn] = useState<string[]>([]);
  const [did, setDid] = useState<number | null>(null);
  const kw = cleanKw(word);
  const key = (q.trim() || kw).toLowerCase();
  const list = s.videos.filter((v) => !v.tags.includes(`kw:${kw}`) && (!key || `${v.t} ${v.c}`.toLowerCase().includes(key))).slice(0, 60);
  const save = async () => {
    setDid(0);
    let bad = "";
    for (const [i, id] of on.entries()) {
      await api("PUT", `/admin/reels-rec/video/${id}`, { add: kw }).catch((e: Error) => (bad = e.message));
      setDid(i + 1);
    }
    s.reload();
    flashText(bad || `「${kw}」加到 ${on.length} 支影片了`);
    onClose();
  };
  return (
    <Layer title="自己加關鍵字" icon="close" onClose={onClose} foot={<Btn kind="go" disabled={!kw || !on.length || did !== null} label={did !== null ? `加入中 ${did}／${on.length}` : !kw ? "先打關鍵字" : on.length ? `加到這 ${on.length} 支影片` : "挑要加的影片"} onPress={() => void save()} />}>
      <TextInput {...NO_AUTOFILL} value={word} onChangeText={setWord} autoFocus={!w} placeholder="關鍵字，例如：抗老" placeholderTextColor={p.faint} accessibilityLabel="關鍵字" maxLength={24} style={{ minHeight: 60, borderRadius: useShape().tag, backgroundColor: p.soft, color: p.ink, fontSize: 22, fontWeight: "800", paddingHorizontal: 18 }} />
      <SearchBox value={q} onChange={setQ} placeholder="找影片或課程名稱" />
      <View>
        {list.map((v) => (
          <VideoRow key={v.id} v={v} note={v.c} onPress={() => setOn((x) => (x.includes(v.id) ? x.filter((y) => y !== v.id) : [...x, v.id]))} right={<Ico name={on.includes(v.id) ? "checkmark-circle" : "ellipse-outline"} size={30} color={on.includes(v.id) ? p.go : p.faint} />} />
        ))}
        {!list.length ? <T size={16} color={p.sub}>找不到影片，換個字試試</T> : null}
      </View>
    </Layer>
  );
}

/** 影片標籤：全部影片，找一支來看或改。 */
export function VideoList({ s, tag, go, onClose, inline }: P & { tag?: string; inline?: boolean }) {
  const p = usePal();
  const [q, setQ] = useState("");
  const [g, setG] = useState<string | null>(null);
  const [n, setN] = useState(40);
  const key = q.trim().toLowerCase();
  const rows = useMemo(() => s.videos.map((v) => ({ v, g: s.groupOfTags(v.tags), text: `${v.t} ${v.c} ${v.tags.map(s.label).join(" ")}`.toLowerCase() })), [s.videos, s.doc, s.label]); // eslint-disable-line react-hooks/exhaustive-deps
  const hit = rows.filter((r) => (!key || r.text.includes(key)) && (!g || r.g.id === g) && (!tag || r.v.tags.includes(tag)));
  const body = (
    <>
      <SearchBox value={q} onChange={(t) => (setQ(t), setN(40))} placeholder="找影片、課程或標籤" />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {s.plans[s.who].rows.filter((r) => r.videos).map((r) => <Tag key={r.group.id} label={r.group.name} count={r.videos} dot={r.group.color} on={g === r.group.id} onPress={() => (setG(g === r.group.id ? null : r.group.id), setN(40))} />)}
      </View>
      <T size={14} color={p.sub}>{hit.length} 支影片</T>
      <View>{hit.slice(0, n).map((r) => <VideoRow key={r.v.id} v={r.v} group={r.g} onPress={() => go({ k: "video", id: r.v.id })} />)}</View>
      {hit.length > n ? <Btn kind="soft" label={`再看 40 支（還有 ${hit.length - n} 支）`} onPress={() => setN(n + 40)} /> : null}
    </>
  );
  return inline ? <View style={{ gap: 16, width: "100%", maxWidth: 860, alignSelf: "center" }}>{body}</View> : <Layer title="影片標籤" onClose={onClose}>{body}</Layer>;
}

const SRC: Record<string, string> = { brand: "品牌", cat: "分類", series: "系列", ai: "AI", me: "自己加" };
/** 單支影片的標籤：看得到 AI 從哪一句抓的，可以刪、可以自己加；改過就鎖住。 */
export function VideoTags({ s, id, onClose }: P & { id: string }) {
  const p = usePal();
  const { tag: r, card } = useShape();
  const res = useApi<RecVideoDetail>(`/admin/reels-rec/video/${id}`);
  const [d, setD] = useState<RecVideoDetail | null>(null);
  const [busy, setBusy] = useState("");
  const [word, setWord] = useState("");
  const [wide, setWide] = useState(340);
  const touched = useRef(false);
  useEffect(() => void (res.data && setD(res.data)), [res.data]);
  const call = async (what: string, run: () => Promise<RecVideoDetail>) => {
    setBusy(what);
    try {
      setD(await run());
      touched.current = true;
      return true;
    } catch (e) {
      flashText((e as Error).message);
      return false;
    } finally {
      setBusy("");
    }
  };
  const put = (what: string, body: object) => call(what, () => api<RecVideoDetail>("PUT", `/admin/reels-rec/video/${id}`, body));
  const add = async () => {
    const w = cleanKw(word);
    if (w && (await put("add", { add: w }))) setWord("");
  };
  const close = () => {
    if (touched.current) s.reload();
    onClose();
  };
  const keys = d?.tags.map((t) => t.key) ?? [];
  const group = s.groupOfTags(keys);
  return (
    <Layer title="影片標籤" onClose={close}>
      {!d ? res.error ? <ErrorView message={res.error} onRetry={res.reload} /> : <LoadingView /> : (
        <>
          <View onLayout={(e) => setWide(Math.min(520, e.nativeEvent.layout.width))} style={{ alignItems: "center" }}>
            <View style={{ borderRadius: card, overflow: "hidden" }}><Thumb p={d.p} w={wide} /></View>
          </View>
          <View style={{ gap: 4 }}>
            <T size={20} w="800">{d.t}</T>
            <T size={15} color={p.sub}>{d.c}</T>
          </View>
          <Head title="這支影片的標籤" />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {d.tags.map((t) => {
              const mine = tagKind(t.key) === "kw";
              return (
                <Pressable key={t.key} accessibilityRole={mine ? "button" : undefined} accessibilityLabel={mine ? `拿掉 ${t.label}` : t.label} disabled={!mine || !!busy} onPress={() => void put("rm", { remove: t.label })} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, borderRadius: r, borderWidth: 1.5, borderColor: p.line, backgroundColor: p.card, paddingHorizontal: 14 }}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.groupOfTags([t.key]).color }} />
                  <T size={17} w="700">{t.label}</T>
                  <T size={13} color={p.faint}>{SRC[t.src]}</T>
                  {mine ? <Ico name="close" size={18} color={p.sub} /> : null}
                </Pressable>
              );
            })}
          </View>
          <AddBox value={word} onChange={setWord} placeholder="自己加關鍵字" label="加" onAdd={() => void add()} />
          <T size={14} color={p.sub}>品牌、分類、系列是跟著教材走的，要改請到教材的編輯畫面。</T>
          <Head title="誰會看到這支" />
          <View>
            {REC_WHO.map((w) => {
              const by = blockedBy(s.doc, w.key, keys);
              return (
                <View key={w.key} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 50, borderBottomWidth: 1, borderColor: p.line }}>
                  <T size={16} w="600" style={{ flex: 1 }}>{w.label}</T>
                  <Swatch color={(by ?? group).color} off={!!by} size={18} />
                  <T size={15} w="700" color={by ? p.bad : p.ink}>{by ? "不出現" : `算在「${group.name}」`}</T>
                </View>
              );
            })}
          </View>
          <Head title="AI 是從這裡看到的" right={<Btn small kind="soft" icon="refresh" label="重抓" busy={busy === "redo"} disabled={!!busy || d.locked} onPress={() => void call("redo", () => api<RecVideoDetail>("POST", `/admin/reels-rec/video/${id}/redo`))} />} />
          <Card bg={p.soft2}>
            {d.lines.length ? d.lines.map((l, i) => (
              <View key={i} style={{ flexDirection: "row", gap: 10 }}>
                {l.s !== null ? <T size={14} color={p.faint} style={{ width: 44, fontVariant: ["tabular-nums"] }}>{secText(l.s)}</T> : null}
                <Marked text={l.text} word={l.w} />
              </View>
            )) : <T size={15} color={p.sub}>{d.basis === "title" ? "這支還沒有逐字稿，先從標題抓的。逐字稿做好會自動重抓。" : d.basis === "tr" ? "讀過逐字稿了，沒有可以指出來的句子。" : "AI 還沒讀到這一支。"}</T>}
          </Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 }}>
            <View style={{ flex: 1 }}>
              <T size={17} w="700">我改過的，AI 不要再動</T>
              <T size={14} color={p.sub}>關掉的話，逐字稿做好時 AI 會重抓</T>
            </View>
            <Toggle label="我改過的，AI 不要再動" on={d.locked} onPress={() => void put("lock", { locked: !d.locked })} />
          </View>
        </>
      )}
    </Layer>
  );
}
