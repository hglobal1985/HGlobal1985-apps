/** 微信影片分類：NAS 上的影片在短影音放哪一類。平常照標籤自動分；點選好幾支（或這一類全部）一起改。 */
import { useState } from "react";
import { View } from "react-native";
import { api, refresh, useMore, withQuery } from "@kit/data";
import { useRoom, useTheme } from "@kit/theme";
import { Button, Card, Chips, EditSheet, EmptyState, ErrorView, Field, flashFail, Icon, Img, List, LoadingRow, Press, SkeletonRows, Text, undoBar, type UndoInfo } from "@kit/ui";
import { FILM_SHELVES, type FilmMove, type FilmsGone, type FilmShelf, type ReelFilm, type ReelFilms } from "@shared/reel-films.ts";
import { REEL_TAB_NAMES, REEL_TOPIC_TABS, type ReelTopicTab } from "@shared/stage.ts";
import { clock } from "@shared/time.ts";
import { AdminScreen } from "../screen.tsx";

const PATH = "/admin/reel-films";
const again = (): void => void refresh(PATH);
const shelfName = (k: FilmShelf): string => (k === "all" ? "全部" : k === "none" ? "還沒分到" : k === "off" ? "不放" : REEL_TAB_NAMES[k]);

export default function ReelFilmsPage() {
  const { sp } = useTheme();
  const room = useRoom("wide");
  const [shelf, setShelfNow] = useState<FilmShelf>("all");
  const [q, setQNow] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  /** 這個篩選的每一支（還沒往下滑、沒列出來的也算）。 */
  const [every, setEvery] = useState(false);
  const [sheet, setSheet] = useState(false);
  const clear = () => (setPicked(new Set()), setEvery(false));
  const setShelf = (k: FilmShelf) => (setShelfNow(k), clear());
  const setQ = (v: string) => (setQNow(v), clear());
  const { items, first, more, loadingMore, loading, fail, reload } = useMore<ReelFilm, ReelFilms>(withQuery(PATH, { shelf: shelf === "all" ? undefined : shelf, q: q.trim() || undefined }), { fresh: 0 });
  const per = Math.max(3, Math.floor(room / 190));
  const gap = 10;
  const w = Math.floor((room - gap * (per - 1)) / per);
  const n = every ? (first?.total ?? 0) : picked.size;
  const tap = (id: string) => {
    const next = new Set(every ? items.map((x) => x.id) : picked);
    if (!next.delete(id)) next.add(id);
    setEvery(false);
    setPicked(next);
  };
  const save = async (to: FilmMove["to"]): Promise<boolean> => {
    try {
      const body: FilmMove = every ? { all: { shelf, q: q.trim() }, to } : { ids: [...picked], to };
      const done = await api<{ undo: UndoInfo }>("POST", PATH, body);
      undoBar(done.undo, again);
      clear();
      again();
      return true;
    } catch (e) {
      flashFail(e);
      return false;
    }
  };
  const footer = n ? (
    <View style={{ flexDirection: "row", gap: sp(10) }}>
      <Button variant="cancel" label="取消" onPress={clear} />
      <View style={{ flex: 1 }}>
        <Button fullWidth label={`把 ${n} 支放到…`} onPress={() => setSheet(true)} />
      </View>
    </View>
  ) : undefined;
  return (
    <AdminScreen code="reel-films" count={first?.total} onRefresh={reload} footer={footer}>
      {first?.gone.ask ? <Gone ask={first.gone.ask} /> : null}
      <Field kind="search" value={q} onChange={setQ} placeholder="搜尋名稱、標籤、帳號" clearable />
      <Chips value={shelf} onChange={setShelf} options={FILM_SHELVES.filter((k) => k !== "off" || first?.counts.off || shelf === "off").map((key) => ({ key, label: shelfName(key), count: first?.counts[key] ?? 0 }))} />
      {loading ? (
        <SkeletonRows picture />
      ) : fail && !first ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : (
        <>
          {first?.total ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: 44 }}>
              <Text tone="muted" style={{ flex: 1 }}>
                {first.live ? `${first.live} 支會出現在短影音` : "現在都只有管理員看得到，還不會出現在短影音"}
                {first.gone.off ? `；另外 ${first.gone.off} 支 NAS 上已經刪掉，自動下架了` : ""}
              </Text>
              <Button size="small" variant="secondary" label={every ? "已全選" : `全選 ${first.total} 支`} onPress={() => (every ? clear() : setEvery(true))} />
            </View>
          ) : null}
          <List
            key={per}
            items={items}
            keyOf={(x) => x.id}
            columns={per}
            gap={gap}
            rowHeight={Math.round(w * 1.25) + 96}
            more={more}
            empty={<EmptyState compact icon="ph-film-strip-fill" title={q.trim() ? `找不到「${q.trim()}」` : "這裡還沒有影片"} body={q.trim() || shelf !== "all" ? undefined : "NAS 接好以後，影片會自動出現在這裡。"} />}
            render={(x) => <Film x={x} w={w} on={every || picked.has(x.id)} onPress={() => tap(x.id)} />}
          />
          {loadingMore ? <LoadingRow /> : null}
        </>
      )}
      {sheet ? <PutSheet n={n} first={every ? [] : items.filter((x) => picked.has(x.id))} onSave={save} onClose={() => setSheet(false)} /> : null}
    </AdminScreen>
  );
}
/** NAS 一次不見太多影片：多半是 NAS 或同步出問題，先不下架，由他決定。 */
function Gone({ ask }: { ask: NonNullable<FilmsGone["ask"]> }) {
  const agree = async () => {
    try {
      undoBar((await api<{ undo: UndoInfo }>("POST", `${PATH}/gone`, { n: ask.n })).undo, again);
      again();
    } catch (e) {
      flashFail(e);
    }
  };
  return (
    <Card>
      <Text bold>{`NAS 上一次少了 ${ask.n} 支影片（原本 ${ask.total} 支），先沒有下架`}</Text>
      <Text tone="muted">不是你刪的：請檢查 NAS 和雲端同步，影片回來就沒事了。是你刪的：按「確定下架」。</Text>
      <Button variant="secondary" label={`確定下架 ${ask.n} 支`} onPress={() => void agree()} />
    </Card>
  );
}
function Film({ x, w, on, onPress }: { x: ReelFilm; w: number; on: boolean; onPress: () => void }) {
  const { c, sp } = useTheme();
  const put = x.how === "off" ? "不放" : x.topics.map((k) => REEL_TAB_NAMES[k]).join("、") || "還沒分到";
  const dark = { borderRadius: 999, backgroundColor: c.ink, opacity: 0.8 } as const;
  return (
    <Press squeeze="row" role="checkbox" aria-checked={on} label={`選：${x.title}（${put}）`} onPress={onPress}>
      <View style={{ width: w, borderRadius: 14, overflow: "hidden", borderWidth: 2, borderColor: on ? c.accent : c.border, backgroundColor: c.surface }}>
        <View style={{ width: "100%", height: Math.round(w * 1.25), backgroundColor: c.surfaceMuted }}>
          <Img src={x.pic} w={w} fill fallback="none" />
          <View style={{ position: "absolute", top: 6, left: 6, width: 27, height: 27, alignItems: "center", justifyContent: "center", ...dark, ...(on ? { backgroundColor: c.accent, opacity: 1 } : {}) }}>
            <Icon name={on ? "checkmark" : "ellipse-outline"} size={16} color={c.onInk} fixed />
          </View>
          <View style={{ position: "absolute", right: 6, bottom: 6, paddingHorizontal: 7, paddingVertical: 1, ...dark }}>
            <Text variant="tiny" bold fixed style={{ color: c.onInk }}>
              {clock(x.seconds)}
            </Text>
          </View>
        </View>
        <View style={{ padding: sp(8), gap: sp(2) }}>
          <Text variant="callout" bold lines={2}>
            {x.title}
          </Text>
          <Text variant="caption" bold tone={x.how !== "off" && x.topics.length ? "accent" : "muted"} lines={1}>
            {x.how === "pick" ? `${put}（自己選的）` : put}
          </Text>
        </View>
      </View>
    </Press>
  );
}
/** 放到哪幾類：可以選好幾類；也可以回到自動、或不放進短影音。 */
function PutSheet({ n, first, onSave, onClose }: { n: number; first: readonly ReelFilm[]; onSave: (to: FilmMove["to"]) => Promise<boolean>; onClose: () => void }) {
  const { sp } = useTheme();
  // 每一支都有的那幾類先選好。
  const [now, setNow] = useState<ReelTopicTab[]>(() => (first.length ? REEL_TOPIC_TABS.filter((k) => first.every((x) => x.topics.includes(k))) : []));
  const [other, setOther] = useState<"auto" | "off" | "">("");
  const flip = (k: ReelTopicTab) => (setOther(""), setNow((was) => (was.includes(k) ? was.filter((x) => x !== k) : [...was, k])));
  return (
    <EditSheet title={`${n} 支放到哪一類`} subtitle="可以選好幾類；每一支都會一起出現在推薦" dirty why={other || now.length ? undefined : "請選一類"} onSave={() => onSave(other || now)} onClose={onClose}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(10) }}>
        {REEL_TOPIC_TABS.map((k) => (
          <Button key={k} variant={!other && now.includes(k) ? "primary" : "secondary"} label={REEL_TAB_NAMES[k]} onPress={() => flip(k)} />
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(10), marginTop: sp(8) }}>
        <Button variant={other === "auto" ? "primary" : "secondary"} label="照標籤自動分" onPress={() => setOther("auto")} />
        <Button variant={other === "off" ? "primary" : "secondary"} label="不放進短影音" onPress={() => setOther("off")} />
      </View>
    </EditSheet>
  );
}
