/** 現在打開哪一個的設定。手機從下面升起來；電腦固定在右邊那一欄，沒打開哪一筆時就是整張卡的設定。 */
import { type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, IconButton, Press, Text, useSheetDismiss } from "@kit/ui";
import { BlockForm } from "./block-form.tsx";
import { CourseForm, useCourseTabs } from "./course-form.tsx";
import { type Open, useDesk, useDoc } from "./desk.ts";
import { LessonForm, useLessonTabs } from "./lesson-form.tsx";
import { fulls, isFull, listed, shownIn } from "./order.ts";
import { type Tab, Tabs } from "./parts.tsx";

type Now = NonNullable<Open>;
export function PanelSheet() {
  const desk = useDesk();
  const open = desk.open.use();
  const { title, right } = useHead(open);
  if (!open) return null;
  return (
    <BottomSheet
      title={title}
      tall
      bare
      scroll={false}
      closeLabel={false}
      onClose={() => desk.open.set(null)}
      right={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {right}
          <Done />
        </View>
      }
    >
      <Body open={open} />
    </BottomSheet>
  );
}
function Done() {
  const close = useSheetDismiss();
  const { c, sz, sp } = useTheme();
  return (
    <Press onPress={() => close()} style={{ minHeight: sz(42), borderRadius: 21, paddingHorizontal: sp(18), backgroundColor: c.accentSoft, justifyContent: "center" }}>
      <Text bold tone="accent">
        完成
      </Text>
    </Press>
  );
}
export function PanelAside() {
  const desk = useDesk();
  const { sp } = useTheme();
  const open = desk.open.use() ?? { on: "course" as const };
  const { title, right } = useHead(open);
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 56, paddingLeft: sp(18), paddingRight: sp(8) }}>
        <Text variant="title" role="heading" aria-level={2} style={{ flex: 1 }}>
          {title}
        </Text>
        {right}
        {open.on === "course" ? null : <IconButton icon="ph-x-bold" size={20} label="回到整張卡的設定" onPress={() => desk.open.set(null)} />}
      </View>
      <Body open={open} aside />
    </View>
  );
}

/** 標題和「上一堂、下一堂」。 */
function useHead(open: Open): { title: string; right: ReactNode } {
  const desk = useDesk();
  const look = desk.look.use();
  const order = useDoc((d) => d.order);
  const lessons = useDoc((d) => d.lessons);
  const list = useDoc((d) => d.course.kind === "list");
  if (open?.on !== "lesson") return { title: open?.on === "block" ? "區塊" : list ? "這張清單的設定" : "這門課的設定", right: null };
  const full = isFull({ order, lessons }, open.id);
  const all = full ? fulls({ order, lessons }) : listed({ order, lessons });
  // 上一堂、下一堂照現在這個分頁走；打開的這一筆不在這個分頁（剛剛才改成只放附件），就照整張卡的順序。
  const near = all.filter(shownIn({ order, lessons }, look));
  const ids = near.includes(open.id) ? near : all;
  const at = ids.indexOf(open.id);
  const to = (by: number) => ids[at + by] && desk.open.set({ on: "lesson", id: ids[at + by]!, tab: open.tab });
  const unit = list ? "筆" : "堂";
  return {
    title: full ? "完整版" : `第 ${at + 1} ${unit}`,
    right: (
      <>
        <IconButton icon="ph-caret-left-bold" size={20} label={`上一${unit}`} disabled={at <= 0} onPress={() => to(-1)} />
        <IconButton icon="ph-caret-right-bold" size={20} label={`下一${unit}`} disabled={at >= ids.length - 1} onPress={() => to(1)} />
      </>
    ),
  };
}
function Body({ open, aside }: { open: Now; /** 固定在旁邊的那一格。 */ aside?: boolean }) {
  if (open.on === "lesson") return <LessonBody open={open} />;
  if (open.on === "block")
    return (
      <Page at={open.id}>
        <BlockForm key={open.id} id={open.id} />
      </Page>
    );
  return <CourseBody open={open} aside={aside} />;
}
function LessonBody({ open }: { open: Now & { on: "lesson" } }) {
  const tabs = useLessonTabs(open.id);
  const { tab, set } = useTab(open, tabs);
  return (
    <Page tabs={tabs} tab={tab} onTab={set} at={`${open.id}.${tab}`}>
      <LessonForm key={open.id} id={open.id} tab={tab} />
    </Page>
  );
}
function CourseBody({ open, aside }: { open: Now & { on: "course" }; aside?: boolean }) {
  const tabs = useCourseTabs();
  const { tab, set } = useTab(open, tabs);
  return (
    <Page tabs={tabs} tab={tab} onTab={set} at={tab}>
      <CourseForm tab={tab} bare={aside} />
    </Page>
  );
}
function useTab(open: Now & { tab?: string }, tabs: readonly Tab[]) {
  const desk = useDesk();
  const tab = tabs.some((t) => t.key === open.tab) ? open.tab! : tabs[0]!.key;
  return { tab, set: (key: string) => desk.open.set({ ...open, tab: key } as Now) };
}
/** at 換了（換分頁、換一堂）就從最上面開始看。 */
function Page({ tabs, tab = "", onTab, at, children }: { tabs?: readonly Tab[]; tab?: string; onTab?: (key: string) => void; at: string; children: ReactNode }) {
  const { sp } = useTheme();
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      {tabs && onTab ? <Tabs tabs={tabs} value={tab} onChange={onTab} /> : null}
      <ScrollView key={at} {...({ dataSet: { scroll: "sheet" } } as object)} style={{ flex: 1 }} contentContainerStyle={{ padding: sp(16), paddingBottom: sp(40) }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  );
}
