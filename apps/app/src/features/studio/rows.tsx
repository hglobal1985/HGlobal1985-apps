/** 一列一列的教材：可以拖、點了打開設定；每個區塊最下面都有「＋」。分列表、縮圖、附件三個分頁，和課程頁一樣（look-tabs.tsx）。每一列只看自己那一筆，200 多筆也不會卡。 */
import { memo, useMemo, useRef } from "react";
import { View, type HostInstance } from "react-native";
import { useTheme, shadow } from "@kit/theme";
import { Icon, Menu, Press, Text, type IconName } from "@kit/ui";
import { fileKind } from "@shared/links.ts";
import { FULL_BLOCK } from "@shared/full.ts";
import { FULL, type LessonDoc } from "@shared/studio.ts";
import { act, blockName, duplicate, orderByDate, removeBlock, removeLessons, stepBlock, stepLesson, toFiles } from "./actions.ts";
import { type Desk, useDesk, useDoc } from "./desk.ts";
import { useDrag } from "./drag";
import { dropAt, hasAdd, isFull, type Look, lookGroups, shownTitle, type Slot } from "./order.ts";
import { Grid } from "./look-tabs.tsx";
import { fileIcon } from "./pics.ts";
import { Thumb } from "./thumb.tsx";

const readSlot = (s: string | null): Slot | null => (s ? { kind: s[0] === "l" ? "lesson" : s[0] === "b" ? "block" : "add", id: s.slice(2) } : null);
/** 離畫面很遠的列先不畫（瀏覽器自己處理），高度先當作 80。 */
const FAR = { contentVisibility: "auto", containIntrinsicSize: "auto 80px" } as object;

export function Rows() {
  const desk = useDesk();
  const { c, sp } = useTheme();
  const box = useRef<HostInstance>(null);
  // 分組和前台一樣；只有分組真的變了才重畫整份清單。
  const look = desk.look.use();
  const shape = useDoc((d) => JSON.stringify(lookGroups(d, look)));
  const groups = useMemo(() => JSON.parse(shape) as ReturnType<typeof lookGroups>, [shape]);
  const blocks = useDoc((d) => d.blocks);
  const all = desk.course.use((x) => x.can.materials);
  useDrag(box, {
    lifted: `${shadow.lift}, 0px 0px 0px 2.5px ${c.gold}`,
    can: (slot) => all && look !== "grid" && slot.startsWith("l:"),
    fits: (slot, before) => dropAt(desk.doc, slot.slice(2), readSlot(before)) !== null,
    drop: (slot, before) => desk.sort(dropAt(desk.doc, slot.slice(2), readSlot(before))),
    step: (slot, by) => stepLesson(desk, slot.slice(2), by),
  });
  let no = 0;
  return (
    <View ref={box} style={{ paddingHorizontal: sp(8) }}>
      {groups.flatMap((g) => [
        g.block ? <BlockHead key={`b:${g.block}`} id={g.block} n={g.lessons.length} all={g.all} look={look} /> : null,
        look === "grid" ? <Grid key={`g:${g.block}`} ids={g.lessons} /> : g.lessons.map((id) => <LessonRow key={id} id={id} no={g.block === FULL ? 0 : ++no} drag={all && g.block !== FULL} look={look} />),
        all && hasAdd(blocks, g.block, g.lessons.length, groups.length) ? <AddRow key={`a:${g.block}`} block={g.block} asFile={look === "files"} /> : null,
      ])}
    </View>
  );
}

/** 點一筆：平常打開設定，正在選取好幾筆時是選起來。 */
export function tapLesson(desk: Desk, id: string): void {
  if (!desk.picked.get()) return desk.open.set({ on: "lesson", id });
  desk.picked.set((p) => {
    const next = new Set(p);
    if (!next.delete(id)) next.add(id);
    return next;
  });
}
const LessonRow = memo(function LessonRow({ id, no, drag, look }: { id: string; no: number; drag: boolean; look: Look }) {
  const desk = useDesk();
  const { c, sz, sp } = useTheme();
  const l = useDoc((d) => d.lessons[id]);
  const day = useDoc((d) => d.course.starts);
  const media = desk.media.use((m) => (l?.media ? m[l.media] : undefined));
  const now = desk.open.use((o) => o?.on === "lesson" && o.id === id);
  const bad = desk.problems.use((list) => list.some((p) => p.path.startsWith(`l:${id}.`)));
  const picked = desk.picked.use((p) => (p ? p.has(id) : null));
  const all = desk.course.use((x) => x.can.materials);
  const title = useDoc((d) => (d.lessons[id] ? shownTitle(d, d.lessons[id]) : ""));
  /** 放在最後那一塊的完整版：不能拖，順序跟著它原本的區塊。 */
  const full = useDoc((d) => isFull(d, id));
  if (!l) return null;
  // 有哪幾種檔案就排哪幾種圖示，和網站上一樣（杜杜龍 2026-12-30：不用迴紋針）。
  const kinds = l.files.flatMap((f) => (f.main ? [] : [f.type]));
  const files = [...new Set(kinds)].map((type) => ({ type, n: kinds.filter((k) => k === type).length }));
  const tap = () => tapLesson(desk, id);
  const ring = bad ? c.danger : now || picked ? c.accent : null;
  return (
    <View {...({ dataSet: { slot: `l:${id}` } } as object)} style={[{ padding: 4 }, FAR]}>
      <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: c.surface, borderRadius: 18, boxShadow: ring ? `0px 0px 0px 2.5px ${ring}` : shadow.card }}>
        {picked !== null ? (
          <Press label={picked ? "取消選取" : "選取"} role="checkbox" aria-checked={picked} onPress={tap} style={{ width: sz(44), alignSelf: "stretch", alignItems: "center", justifyContent: "center" }}>
            <Icon name={picked ? "ph-check-circle-fill" : "ph-circle"} size={26} color={picked ? c.accent : c.textMuted} />
          </Press>
        ) : drag ? (
          <View {...({ dataSet: { grip: "" }, tabIndex: 0 } as object)} role="button" aria-label={`移動「${l.title || "沒有標題"}」，可以拖，也可以按上下鍵`} style={[{ width: sz(38), alignSelf: "stretch", alignItems: "center", justifyContent: "center" }, { touchAction: "none", cursor: "grab", userSelect: "none" } as object]}>
            <Icon name="ph-dots-six-vertical-bold" size={22} color={c.textMuted} />
          </View>
        ) : (
          <View style={{ width: sp(10) }} />
        )}
        <Press squeeze="row" onPress={tap} label={`${no ? `第 ${no} 堂，` : ""}${l.title || "沒有標題"}`} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(11), paddingVertical: sp(9), paddingRight: sp(10) }}>
          <Thumb lesson={l} media={media} />
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <Text bold lines={2} tone={title || l.isSummary ? "default" : "danger"} style={{ lineHeight: 21 }}>
              {title || (l.isSummary ? "總結" : "還沒有標題")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: sp(10), rowGap: 1 }}>
              {l.people.length ? <Bit icon="ph-user-fill" text={l.people.length > 2 ? `${l.people[0]!.name} 等 ${l.people.length} 位` : l.people.map((p) => p.name).join("、")} /> : null}
              {files.length ? (
                <View role="img" aria-label={`附件：${files.map((f) => `${fileKind(f.type).label} ${f.n} 份`).join("、")}`} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 5 }}>
                  {files.map((f) => (
                    <FileBit key={f.type} {...f} />
                  ))}
                </View>
              ) : null}
              {l.on && l.on !== day ? <Bit icon="ph-calendar-dots-fill" text={l.on.replaceAll("-", "/")} whole /> : null}
              {(l.short ?? l.sys?.short) ? <Bit icon="ph-lightning-fill" text="短片" /> : null}
              {full ? <Bit icon="ph-film-strip-fill" text="完整版" /> : null}
              {look === "files" && l.media ? <Bit icon="ph-folder-simple-bold" text={l.asFile ? "只在附件" : "影片在列表"} /> : null}
            </View>
          </View>
          {picked === null && !drag && !l.fullMark ? <Icon name="ph-caret-right-bold" size={16} color={c.textMuted} /> : null}
        </Press>
        {picked === null ? <RowMenu l={l} title={title} full={full} /> : null}
      </View>
    </View>
  );
});
/** 一筆教材的「⋯」：列表和縮圖同一份。放在最後那一塊的完整版只能取消標示、換區塊。 */
export function RowMenu({ l, title, full }: { l: LessonDoc; title: string; full: boolean }) {
  const desk = useDesk();
  const all = desk.course.use((x) => x.can.materials);
  const id = l.id;
  if (!all || (full && !l.fullMark)) return null;
  const pick = { label: "選取好幾筆", icon: "ph-check-square-bold" as const, onPress: () => desk.picked.set(new Set([id])) };
  const drop = { label: "刪除", icon: "ph-trash-bold" as const, danger: true, onPress: () => removeLessons(desk, [id]) };
  return (
    <Menu
      label={`「${title || "沒有標題"}」的更多動作`}
      items={full ? [
        { label: "取消「完整版」標示", sub: "回到原本的區塊和標題", icon: "ph-film-strip-bold", onPress: () => act(desk, "已取消「完整版」標示", (d) => ({ ...d, lessons: { ...d.lessons, [id]: { ...d.lessons[id]!, fullMark: false } } })) },
        { label: "換成別的區塊的完整版", sub: "標題會跟著那個區塊改", icon: "ph-arrow-square-out-bold", onPress: () => desk.moving.set([id]) },
        pick, drop,
      ] : [
        { label: "往上移", icon: "ph-arrow-up-bold", onPress: () => stepLesson(desk, id, -1) },
        { label: "往下移", icon: "ph-arrow-down-bold", onPress: () => stepLesson(desk, id, 1) },
        { label: "移到別的地方", sub: "別的區塊、別張卡", icon: "ph-arrow-square-out-bold", onPress: () => desk.moving.set([id]) },
        l.media ? { label: l.asFile ? "放回列表" : "只放在「附件」", sub: l.asFile ? undefined : "列表和縮圖不顯示這支影片", icon: "ph-folder-simple-bold", onPress: () => toFiles(desk, [id], !l.asFile) } : null,
        { label: "複製一份", icon: "ph-copy-bold", onPress: () => duplicate(desk, id) },
        pick, drop,
      ]}
    />
  );
}
/** 一種檔案的圖示；同一種有好幾份才寫數字。 */
function FileBit({ type, n }: { type: string; n: number }) {
  const { tint } = useTheme();
  const [icon, color] = fileIcon(type);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
      <Icon name={icon} size={17} color={tint(color)} />
      {n > 1 ? (
        <Text variant="caption" tone="muted">
          {n}
        </Text>
      ) : null}
    </View>
  );
}
function Bit({ icon, text, whole }: { icon: IconName; text: string; /** 一定要看得到全部，不可以切掉（日期）。 */ whole?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3, minWidth: 0, flexShrink: whole ? 0 : 1 }}>
      <Icon name={icon} size={14} color={c.textMuted} />
      <Text variant="caption" tone="muted" lines={1} style={{ flexShrink: 1 }}>
        {text}
      </Text>
    </View>
  );
}

const BlockHead = memo(function BlockHead({ id, n, all: total, look }: { id: string; n: number; /** 這一區全部有幾筆（別的分頁的也算）：刪區塊時要問。 */ all: number; look: Look }) {
  const desk = useDesk();
  const { c, sp } = useTheme();
  const b = useDoc((d) => d.blocks[id]);
  const from = desk.course.use((x) => (b?.link ? x.linked[b.link] : undefined));
  const all = desk.course.use((x) => x.can.materials);
  const now = desk.open.use((o) => o?.on === "block" && o.id === id);
  const full = id === FULL;
  const name = full ? FULL_BLOCK : b?.title.trim() || "沒有名稱的區塊";
  return (
    <View {...({ dataSet: { slot: `b:${id}` } } as object)} style={{ paddingTop: sp(14), paddingBottom: sp(2) }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: sp(10) }}>
        <Press squeeze="row" disabled={full || !all} onPress={() => desk.open.set({ on: "block", id })} label={`區塊「${name}」的設定`} style={{ flex: 1, minWidth: 0, minHeight: 48, justifyContent: "center" }}>
          <Text variant="headline" lines={2} tone={now ? "accent" : full || b?.title.trim() ? "default" : "muted"}>
            {name}
          </Text>
          <Text variant="caption" tone="muted">
            {b?.link ? "內容來自別張卡" : full ? `${n} 筆・標示「完整版」的自動放在這裡，和網站上一樣` : n || !total ? `${n} 筆` : look === "files" ? "這一區沒有附件" : `教材都在「附件」（${total} 筆）`}
          </Text>
        </Press>
        {full || !all ? null : (
          <Menu
            label={`區塊「${name}」的更多動作`}
            items={[
              { label: "區塊設定", sub: "名稱、分類、品牌、封面", icon: "ph-pencil-simple-bold", onPress: () => desk.open.set({ on: "block", id }) },
              !b?.link && { label: "移動教材到這裡", icon: "ph-swap-bold", onPress: () => desk.gather.set(id) },
              { label: "整個區塊往上移", icon: "ph-arrow-up-bold", onPress: () => stepBlock(desk, id, -1) },
              { label: "整個區塊往下移", icon: "ph-arrow-down-bold", onPress: () => stepBlock(desk, id, 1) },
              { label: "調整區塊順序", icon: "ph-sort-ascending-bold", onPress: () => desk.ordering.set(true) },
              { label: "照日期排，新的在上面", icon: "ph-calendar-dots-fill", onPress: () => orderByDate(desk, "new") },
              { label: "照日期排，舊的在上面", icon: "ph-calendar-dots-fill", onPress: () => orderByDate(desk, "old") },
              { label: "刪除區塊", icon: "ph-trash-bold", danger: true, onPress: () => (total ? desk.dropping.set(id) : removeBlock(desk, id, null)) },
            ]}
          />
        )}
      </View>
      {b?.link ? (
        <Press squeeze="row" href={from ? `/studio/${from.course.id}` : undefined} disabled={!from} style={{ margin: 4, padding: sp(12), borderRadius: 18, backgroundColor: c.accentSoft, flexDirection: "row", alignItems: "center", gap: sp(10) }}>
          <Icon name="ph-link-bold" size={22} color={c.accentText} />
          <Text variant="callout" style={{ flex: 1 }}>
            {from ? `${from.lessons.length} 筆，來自《${from.course.title}》的「${from.title || "沒有名稱的區塊"}」。要改內容請到那一張卡。` : "發布之後才會帶出內容"}
          </Text>
          {from ? <Icon name="ph-caret-right-bold" size={16} color={c.accentText} /> : null}
        </Press>
      ) : null}
    </View>
  );
});

function AddRow({ block, asFile }: { block: string; asFile: boolean }) {
  const desk = useDesk();
  const { c, sz, sp } = useTheme();
  const name = useDoc((d) => (block ? blockName(d, block) : ""));
  return (
    <View {...({ dataSet: { slot: `a:${block}` } } as object)} style={{ padding: 4, paddingBottom: sp(6) }}>
      <Press squeeze="row" label={`新增${asFile ? "附件" : "教材"}${name ? `到「${name}」` : ""}`} onPress={() => desk.adding.set({ block, asFile })} style={{ minHeight: sz(58), borderRadius: 18, borderWidth: 2, borderStyle: "dashed", borderColor: c.accent, backgroundColor: c.accentSoft, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(8), paddingHorizontal: sp(12) }}>
        <Icon name="ph-plus-bold" size={20} color={c.accentText} />
        <Text bold tone="accent">
          {asFile ? "貼上網址或選檔案，放進附件" : "貼上網址、選檔案或錄音"}
        </Text>
      </Press>
    </View>
  );
}
