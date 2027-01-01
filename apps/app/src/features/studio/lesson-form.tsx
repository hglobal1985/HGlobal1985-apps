/** 一堂（一筆教材）的設定：手機在下面升起的面板裡、電腦在右邊，內容是同一份。每一項設定只放在一個分頁，不重複（杜杜龍 2026-12-30）。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { AutoFold, DateSelect, Field, SegmentTabs, SheetRow, SwitchRow } from "@kit/ui";
import { FULL_BLOCK } from "@shared/full.ts";
import { autoParts } from "@shared/parts.ts";
import { FULL, type LessonDoc, LIMITS } from "@shared/studio.ts";
import { dayText } from "@shared/time.ts";
import { duplicate, removeLessons } from "./actions.ts";
import { useDesk, useDoc } from "./desk.ts";
import { LessonCover } from "./lesson-cover.tsx";
import { LessonFiles } from "./lesson-files.tsx";
import { blockOf, isFull, shownTitle } from "./order.ts";
import { Group, type Tab } from "./parts.tsx";
import { PeopleForm } from "./people.tsx";
import { lessonTab } from "./publish.ts";
import { TimeRange } from "./time-range.tsx";
import { LessonUrl } from "./url-live.tsx";

const TABS = [
  { key: "base", label: "基本" },
  { key: "files", label: "內容" },
  { key: "people", label: "人" },
  { key: "more", label: "進階" },
] as const;
/** 有填錯的分頁標紅。 */
export function useLessonTabs(id: string): Tab[] {
  const bad = useDesk().problems.use((l) => l.filter((p) => p.path.startsWith(`l:${id}.`)).map((p) => lessonTab(p.path.split(".")[1] ?? "")).join());
  return TABS.map((t) => ({ ...t, bad: bad.split(",").includes(t.key) }));
}
export function LessonForm({ id, tab }: { id: string; tab: string }) {
  const { sp } = useTheme();
  const l = useDoc((d) => d.lessons[id]);
  if (!l) return null;
  return <AutoFold key={tab} gap={sp(16)}>{tab === "files" ? <LessonFiles id={id} /> : tab === "people" ? <PeopleForm id={id} /> : tab === "more" ? <More l={l} /> : <Base l={l} />}</AutoFold>;
}

function Base({ l }: { l: LessonDoc }) {
  const desk = useDesk();
  const { sp } = useTheme();
  const day = useDoc((d) => d.course.starts);
  const bad = desk.problems.use((list) => list.find((p) => p.path === `l:${l.id}.title`)?.text);
  const m = desk.media.use((x) => (l.media ? x[l.media] : undefined));
  const title = useDoc((d) => shownTitle(d, l));
  const auto = useDoc((d) => isFull(d, l.id));
  const why = desk.whyLesson(l.id, "title");
  return (
    <>
      <Field label="標題" multiline rows={2} value={title} onChange={(title) => desk.lesson(l.id, { title: title.replace(/\s*\n\s*/g, " ") })} max={LIMITS.title} error={bad} hint={why ?? (auto ? `完整版的標題自動寫成「區塊名稱 完整版」${l.fullMark ? "；到「進階」取消標示，就會回到原本的標題" : ""}` : undefined)} disabled={!!why || auto} placeholder={l.isSummary ? "總結" : "例如：王示範－夢想從這裡開始"} />
      <View style={{ marginTop: -sp(12) }}>
        <LessonUrl id={l.id} />
      </View>
      <LessonCover id={l.id} />
      {m ? <TimeRange id={l.id} /> : <Field label="大約幾分鐘" kind="number" value={l.minutes ? String(l.minutes) : ""} onChange={(v) => desk.lesson(l.id, { minutes: Math.min(1440, Number(v.replace(/\D/g, "")) || 0) })} placeholder="不寫也可以" disabled={!!desk.whyLesson(l.id, "minutes")} />}
      <DateSelect label="日期" value={l.on} onChange={(on) => desk.lesson(l.id, { on })} clearable placeholder={day ? `和課程同一天（${dayText(day)}）` : "選日期"} disabled={!!desk.whyLesson(l.id, "on")} />
    </>
  );
}

function More({ l }: { l: LessonDoc }) {
  const desk = useDesk();
  const { sp } = useTheme();
  const theme = useDoc((d) => d.course.listType === "theme");
  const full = useDoc((d) => blockOf(d.order, l.id) === FULL);
  const all = desk.course.use((x) => x.can.materials);
  const why = desk.whyLesson(l.id, "isLead");
  const put = (patch: Partial<LessonDoc>) => desk.lesson(l.id, patch, "");
  const three = (v: boolean | null) => (v === null ? "auto" : v ? "yes" : "no");
  const read = (k: string) => (k === "auto" ? null : k === "yes");
  return (
    <>
      <Group title="標示" say={[l.isLead && "主講", l.isTopic && "主題", l.isSummary && "總結", l.fullMark && "完整版", l.asFile && "只在附件"].filter(Boolean).join("、") || undefined}>
        <View style={{ gap: sp(4) }}>
          <SwitchRow label="主講" sub="整堂課只有一位；課程卡片上會寫他的名字" value={l.isLead} onChange={(isLead) => mark("isLead", isLead)} why={why} />
          {theme ? null : <SwitchRow label="主題" sub="這個區塊的主題，一個區塊一筆" value={l.isTopic} onChange={(isTopic) => mark("isTopic", isTopic)} why={why} />}
          <SwitchRow label="總結" sub="一個區塊一筆；標題空白時寫「總結」" value={l.isSummary} onChange={(isSummary) => mark("isSummary", isSummary)} why={why} />
          <SwitchRow label="標示「完整版」" sub={`前台自動放進最後一塊「${FULL_BLOCK}」；看完整版或看分段，進度會互相算`} value={l.fullMark} onChange={(fullMark) => markFull(fullMark)} why={why} />
          {l.media ? <SwitchRow label="只放在「附件」" sub="課程頁的列表和縮圖不顯示這支影片，到「附件」才看得到；也不算堂數" value={l.asFile} onChange={(asFile) => put({ asFile })} why={why} /> : null}
        </View>
      </Group>
      {l.media ? (
        <Group title="是不是短片" hint={l.short === null ? `系統判斷：${l.sys?.short ? "是" : "不是"}` : "你指定的"}>
          <SegmentTabs options={[{ key: "auto", label: "自動" }, { key: "yes", label: "是短片" }, { key: "no", label: "不是" }]} value={three(l.short)} onChange={(k) => (why ? undefined : put({ short: read(k) }))} />
        </Group>
      ) : null}
      {all ? (
        <View>
          {full ? null : <SheetRow icon="ph-arrow-square-out-bold" title="移到別的地方" subtitle="別的區塊、別張卡" onPress={() => desk.moving.set([l.id])} />}
          {full ? null : <SheetRow icon="ph-copy-bold" title="複製一份" subtitle="放在這一筆的下面" onPress={() => duplicate(desk, l.id)} />}
          <SheetRow icon="ph-trash-bold" title="刪除這一筆" danger onPress={() => removeLessons(desk, [l.id])} />
        </View>
      ) : null}
    </>
  );
  /** 標了完整版，還沒分區塊的教材馬上收進「分段」，和發布以後一樣（杜杜龍 2027-01-01）。 */
  function markFull(fullMark: boolean) {
    desk.set((d) => autoParts({ ...d, lessons: { ...d.lessons, [l.id]: { ...d.lessons[l.id]!, fullMark } } }));
  }
  /** 主講整堂課一位，主題、總結一個區塊一筆：勾了這一筆，原本勾的就拿掉。 */
  function mark(k: "isLead" | "isTopic" | "isSummary", on: boolean) {
    if (!on) return put({ [k]: false });
    desk.set((d) => {
      const block = blockOf(d.order, l.id);
      const lessons = Object.fromEntries(Object.entries(d.lessons).map(([id, x]) => [id, id === l.id ? { ...x, [k]: true, ...(k === "isTopic" ? { isSummary: false } : k === "isSummary" ? { isTopic: false } : {}) } : x[k] && (k === "isLead" || blockOf(d.order, id) === block) ? { ...x, [k]: false } : x]));
      return { ...d, lessons };
    });
  }
}
