/** 沒有人在用的照片、檔案，和回收桶。丟進回收桶 30 天內都救得回來；在回收桶裡才能永久刪除。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useMore } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, confirmDanger, EmptyState, ErrorView, flashText, Icon, IconButton, Img, Lightbox, Press, saveFile, SegmentTabs, SkeletonRows, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { LooseDone, LooseItem, LooseKind, LoosePage } from "@shared/covers.ts";
import { sizeText } from "@shared/text.ts";
import { agoText, dayDiff, twDay } from "@shared/time.ts";
import { PicGrid } from "../../studio/covers.tsx";
import { AdminScreen } from "../screen.tsx";

type Tab = LooseKind | "trash";
const PATH = "/admin/loose";
const size = (n: number) => sizeText(n) || "0 KB";
const WHAT: Record<Tab, string> = { pic: "照片", file: "檔案", trash: "檔案" };
/** 一次一批，做到沒有為止；中間斷了，再按一次會接著做。 */
async function all(path: string, step: (n: number) => void): Promise<number> {
  let done = 0;
  for (;;) {
    const r = await api<LooseDone>("POST", path, {});
    done += r.done;
    step(done);
    if (!r.left || !(r.done + r.kept)) return done;
  }
}
export default function Loose() {
  const { sp } = useTheme();
  const [tab, setTab] = useState<Tab>("pic");
  const [busy, setBusy] = useState("");
  const [count, setCount] = useState(0);
  const [big, setBig] = useState<LooseItem | null>(null);
  const { items, first, fail, loading, more, loadingMore, reload } = useMore<LooseItem, LoosePage>(`${PATH}?tab=${tab}`, { fresh: 0 });
  const sums = first?.sums;
  const run = async (key: string, job: () => Promise<void>) => {
    setBusy(key);
    setCount(0);
    try {
      await job();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy("");
    void refresh(PATH, "/admin/storage");
  };
  const drop = (x: LooseItem) =>
    run(x.key, async () => {
      const r = await api<LooseDone & { undo?: UndoInfo }>("POST", `${PATH}/drop?tab=${tab}`, { keys: [x.key] });
      if (r.undo) undoBar(r.undo, () => void refresh(PATH));
      else flashText("又有人在用了，沒有動它");
    });
  const keep = (x: LooseItem) =>
    run(x.key, async () => {
      await api("POST", "/admin/trash/keep", { keys: [x.key] });
      flashText("救回來了，放在「沒有人在用」");
    });
  const erase = async (x: LooseItem | null) => {
    const n = sums?.trash.n ?? 0;
    if (!(await confirmDanger(x ? `永久刪除這個${x.name}` : `永久刪除回收桶裡的 ${n} 個`, "刪了就救不回來。", "永久刪除"))) return;
    void run(x ? x.key : "all", async () => {
      const done = x ? (await api<LooseDone>("POST", "/admin/trash/erase", { keys: [x.key] })).done : await all("/admin/trash/erase", setCount);
      flashText(done ? `刪掉了 ${done} 個` : "又有人在用了，沒有刪");
    });
  };
  const dropAll = () =>
    run("all", async () => {
      const done = await all(`${PATH}/drop?tab=${tab}`, setCount);
      flashText(`${done} 個放進回收桶，30 天內都救得回來`);
    });
  const open = (x: LooseItem) =>
    x.pic
      ? Promise.resolve(setBig(x))
      : run(x.key, async () => {
          const r = await api<{ url: string; name: string }>("GET", `${PATH}/open?key=${encodeURIComponent(x.key)}`);
          await saveFile(r.url, r.name);
        });
  const act = { busy, open, drop, keep, erase: (x: LooseItem) => void erase(x), trash: tab === "trash" };
  const sum = sums?.[tab];
  return (
    <AdminScreen code="loose" onRefresh={reload} sub={first?.at ? `${agoText(first.at)}數的，每天半夜會重新數` : undefined}>
      <SegmentTabs
        options={[{ key: "pic", label: "照片", ...(sums ? { count: sums.pic.n } : {}) }, { key: "file", label: "檔案", ...(sums ? { count: sums.file.n } : {}) }, { key: "trash", label: "回收桶", ...(sums ? { count: sums.trash.n } : {}) }]}
        value={tab}
        onChange={(t) => setTab(t as Tab)}
      />
      {fail && !items.length ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <>
          {sum?.n ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="headline">一共 {size(sum.bytes)}</Text>
                <Text variant="caption" tone="muted">
                  {tab === "trash" ? "放滿 30 天會自動刪掉，不用你處理。" : `這些${WHAT[tab]}不在任何課程、相簿或雲端檔案裡。`}
                </Text>
              </View>
              <Button size="small" variant={tab === "trash" ? "danger" : "secondary"} icon="ph-trash-bold" label={busy === "all" ? `做好 ${count} 個` : tab === "trash" ? "全部永久刪除" : "全部丟進回收桶"} loading={busy === "all"} disabled={!!busy} onPress={() => void (tab === "trash" ? erase(null) : dropAll())} />
            </View>
          ) : null}
          {tab === "pic" ? (
            <PicGrid items={items} more={more} busy={loadingMore} empty={<None tab={tab} />} render={(x) => <Pic x={x} {...act} />} />
          ) : items.length ? (
            <View>
              {items.map((x) => (
                <Row key={x.key} x={x} {...act} />
              ))}
              {more ? <Button fullWidth variant="secondary" label="再看一些" loading={loadingMore} onPress={more} /> : null}
            </View>
          ) : (
            <None tab={tab} />
          )}
        </>
      )}
      {big ? <Lightbox items={[{ url: big.pic!, caption: big.name }]} onClose={() => setBig(null)} /> : null}
    </AdminScreen>
  );
}
const None = ({ tab }: { tab: Tab }) => <EmptyState icon={tab === "trash" ? "ph-trash" : "ph-check-circle-fill"} title={tab === "trash" ? "回收桶是空的" : `沒有多出來的${WHAT[tab]}`} />;
type Act = { x: LooseItem; busy: string; trash: boolean; open: (x: LooseItem) => Promise<void>; drop: (x: LooseItem) => Promise<void>; keep: (x: LooseItem) => Promise<void>; erase: (x: LooseItem) => void };
/** 哪一天的、多大；回收桶裡的寫還剩幾天。 */
function factsOf(x: LooseItem): string {
  if (!x.until) return `${size(x.bytes)}・${agoText(x.at)}`;
  const left = Math.max(0, dayDiff(twDay(), twDay(Date.parse(x.until))));
  return `${size(x.bytes)}・${left ? `${left} 天後自動刪掉` : "今天會刪掉"}`;
}
function Pic({ x, busy, open, drop }: Act) {
  return (
    <View>
      <Press label={`放大看：${x.name}`} onPress={() => void open(x)}>
        <Img src={x.pic} w={220} ratio={16 / 9} fit="contain" radius={12} />
      </Press>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="callout" bold lines={1}>
            {x.name}
          </Text>
          <Text variant="caption" tone="muted" lines={1}>
            {factsOf(x)}
          </Text>
        </View>
        <IconButton icon="trash-outline" size={20} label="丟進回收桶" disabled={!!busy} onPress={() => void drop(x)} />
      </View>
    </View>
  );
}
const ICON = { photo: "ph-image-fill", video: "ph-film-strip-fill", sound: "ph-waveform-bold", file: "ph-file-fill" } as const;
function Row({ x, busy, trash, open, drop, keep, erase }: Act) {
  const { c, sp, sz } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4), paddingVertical: sp(6), borderBottomWidth: 1, borderColor: c.border }}>
      <Press squeeze="row" label={x.pic ? `放大看：${x.name}` : `下載看看：${x.name}`} disabled={!!busy} onPress={() => void open(x)} style={{ flex: 1, minWidth: 0, minHeight: sz(56), flexDirection: "row", alignItems: "center", gap: sp(12) }}>
        <View style={{ width: sz(64), height: sz(44), borderRadius: 10, overflow: "hidden", backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
          {x.pic ? <Img src={x.pic} w={64} fill fit="cover" radius={10} /> : <Icon name={ICON[x.type]} size={24} color={c.textMuted} />}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="callout" bold lines={1}>
            {x.name}
          </Text>
          <Text variant="caption" tone="muted" lines={1}>
            {factsOf(x)}
          </Text>
        </View>
      </Press>
      {trash ? <IconButton icon="ph-arrow-counter-clockwise-bold" size={20} label="救回來" disabled={!!busy} onPress={() => void keep(x)} /> : null}
      <IconButton icon="trash-outline" size={20} label={trash ? "永久刪除" : "丟進回收桶"} disabled={!!busy} onPress={() => (trash ? erase(x) : void drop(x))} />
    </View>
  );
}
