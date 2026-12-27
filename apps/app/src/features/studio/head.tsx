/** 編輯畫面最上面：封面（和展示頁同一個位置）、改了幾項、課名、幾個一眼就要看到的重點。 */
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TextCover as SiteCover } from "@kit/content";
import { go } from "@kit/layers";
import { useTheme, shadow } from "@kit/theme";
import { BottomSheet, fromPic, Icon, IconButton, Img, Menu, Press, SheetRow, SoundKey, Text, type IconName } from "@kit/ui";
import { HEAD_LABEL, VIEW_SCOPE_LABEL } from "@shared/gate.ts";
import { readNewSeries } from "@shared/new-series.ts";
import { priceText } from "@shared/text.ts";
import { dayText } from "@shared/time.ts";
import { centerBelong, UNSORTED } from "@shared/where.ts";
import { useChanges, useDesk, useDoc } from "./desk.ts";
import { lessonDay, lessonDayText } from "./lesson-day.ts";
import { Hint, useOptions } from "./parts.tsx";
import { coursePic } from "./pics.ts";
import { CourseUrl } from "./url-live.tsx";

export function Cover({ onBack }: { onBack?: () => void }) {
  const desk = useDesk();
  const { c, sz, sp } = useTheme();
  const safe = useSafeAreaInsets();
  const course = useDoc((d) => d.course);
  const series = useOptions()?.series.find((s) => s.id === course.series)?.pic ?? null;
  const pic = coursePic(course, series);
  const why = desk.whyCourse("cover");
  return (
    <View style={{ width: "100%", aspectRatio: 16 / 9, backgroundColor: c.accentSoft }}>
      <Img {...fromPic(pic)} w={760} fill eager fallback={<TextCover title={course.title} w={760} />} />
      <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderWidth: 3, borderColor: c.gold, pointerEvents: "none" }} />
      {onBack ? (
        <View {...({ dataSet: { bar: "top" } } as object)} style={{ position: "absolute", left: sp(10), right: sp(6), top: safe.top + sp(8), flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Round icon="ph-x-bold" label="離開編輯" onPress={onBack} />
          <View style={{ borderRadius: 99, backgroundColor: c.surface, boxShadow: shadow.float }}>
            <SoundKey />
          </View>
        </View>
      ) : null}
      <Press disabled={!!why} label="換封面" onPress={() => desk.open.set({ on: "course", tab: "look" })} style={{ position: "absolute", right: sp(12), bottom: sp(12), minHeight: sz(40), borderRadius: 20, paddingHorizontal: sp(14), backgroundColor: c.surface, boxShadow: shadow.float, flexDirection: "row", alignItems: "center", gap: 6, opacity: why ? 0.6 : 1 }}>
        <Icon name="ph-image-bold" size={18} />
        <Text variant="callout" bold>
          換封面
        </Text>
      </Press>
    </View>
  );
}
/** 沒有封面時網站上顯示的樣子：就是網站那一張（跟著佈景主題、字放到最大），不另外畫。 */
export const TextCover = ({ title, w }: { title: string; w: number }) => <SiteCover title={title.trim() || "還沒有名稱"} w={w} h={(w * 9) / 16} />;
function Round({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { c, sz } = useTheme();
  return (
    <Press label={label} onPress={onPress} style={{ width: sz(44), height: sz(44), borderRadius: 99, backgroundColor: c.surface, boxShadow: shadow.float, alignItems: "center", justifyContent: "center" }}>
      <Icon name={icon} size={20} />
    </Press>
  );
}

/** 「3 項修改・還沒發布」；點了看改了哪些。 */
export function Status({ inline }: { /** 跟別的按鈕排在同一列，不要把空間佔滿。 */ inline?: boolean }) {
  const { c, sp } = useTheme();
  const { fresh } = useDesk();
  const { lines, n, dirty } = useChanges();
  const [open, setOpen] = useState(false);
  const same = !dirty && !fresh;
  const text = dirty ? `${n} 項修改・還沒發布` : fresh ? "新的卡片，還沒發布" : "和網站上的一樣";
  return (
    <View style={{ flex: inline ? undefined : 1, minWidth: 0 }}>
      <Press squeeze="row" disabled={!lines.length} label={`${text}，看改了哪些`} onPress={() => setOpen(true)} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name={same ? "ph-check-circle-fill" : "ph-pencil-simple-bold"} size={18} color={same ? c.success : c.accentText} />
        <Text variant="callout" bold tone={same ? "success" : "accent"} lines={1} style={{ flexShrink: 1 }}>
          {text}
        </Text>
      </Press>
      {open ? (
        <BottomSheet title="這次改了這些" subtitle="按「發布」之後，全站馬上看得到" onClose={() => setOpen(false)}>
          {lines.map((x, i) => (
            <View key={i} style={{ flexDirection: "row", gap: sp(10), paddingVertical: sp(4) }}>
              <Icon name="ph-pencil-simple-bold" size={18} color={c.textMuted} />
              <Text style={{ flex: 1 }}>{x}</Text>
            </View>
          ))}
        </BottomSheet>
      ) : null}
    </View>
  );
}
/** 復原、重做。 */
export function Steps() {
  const desk = useDesk();
  const back = desk.steps.use((s) => s.past.length > 0);
  const next = desk.steps.use((s) => s.next.length > 0);
  return (
    <View style={{ flexDirection: "row" }}>
      <IconButton icon="ph-arrow-counter-clockwise-bold" label="復原上一步" disabled={!back} onPress={() => desk.undo()} />
      <IconButton icon="ph-arrow-clockwise-bold" label="重做" disabled={!next} onPress={() => desk.redo()} />
    </View>
  );
}
/** 整張卡的其他動作。 */
export function More({ onVersions }: { onVersions: () => void }) {
  const desk = useDesk();
  const can = desk.course.use((x) => x.can);
  const [made, setMade] = useState(false);
  return (
    <>
      <Menu
        label="這張卡的更多動作"
        items={[
          can.course && { label: "這張卡的設定", icon: "ph-sliders-horizontal-bold", onPress: () => desk.open.set({ on: "course" }) },
          can.materials && { label: "選取好幾筆教材", icon: "ph-check-square-bold", onPress: () => desk.picked.set(new Set()) },
          can.materials && { label: "調整區塊順序", icon: "ph-sort-ascending-bold", onPress: () => desk.ordering.set(true) },
          !desk.fresh && can.course && { label: "名單", sub: "報名或訂閱的人、匯出試算表", icon: "ph-users-three-fill", onPress: () => go(`/course/${desk.id}/roster`) },
          !desk.fresh && can.materials && { label: "舊版本", sub: "看以前的樣子、恢復成那一版", icon: "ph-clock-counter-clockwise-bold", onPress: onVersions },
          !desk.fresh && { label: "誰編過", icon: "ph-users-fill", onPress: () => setMade(true) },
        ]}
      />
      {made ? <Made onClose={() => setMade(false)} /> : null}
    </>
  );
}
function Made({ onClose }: { onClose: () => void }) {
  const x = useDesk().course.use();
  const day = (at: string) => dayText(new Date(Date.parse(at) + 8 * 3600_000).toISOString());
  return (
    <BottomSheet title="誰編過這張卡" onClose={onClose}>
      {x.made ? <SheetRow icon="ph-plus-bold" title={x.made.by || "不知道是誰"} subtitle={`${day(x.made.at)} 建立`} /> : null}
      {x.edited ? <SheetRow icon="ph-pencil-simple-bold" title={x.edited.by || "不知道是誰"} subtitle={`${day(x.edited.at)} 最後一次修改`} /> : null}
      <Hint>每一次改了什麼，在「舊版本」裡都看得到。</Hint>
    </BottomSheet>
  );
}

/** 課名和重點：點了就改那一項。 */
export function Title() {
  const desk = useDesk();
  const { c, sz, sp } = useTheme();
  const course = useDoc((d) => d.course);
  const options = useOptions();
  const bad = desk.problems.use((l) => l.some((p) => p.path === "c.title"));
  const can = desk.course.use((x) => x.can.course);
  const series = options?.series.find((s) => s.id === course.series && s.name !== UNSORTED);
  const list = course.kind === "list";
  const filmed = useDoc(lessonDay);
  const price = course.priceTba ? "費用待定" : priceText(course.price);
  const chips: { tab: string; icon: IconName; text: string; hot?: boolean }[] = [
    ...(course.status === "published" ? [] : [{ tab: "more", icon: "ph-archive-bold" as const, text: course.status === "archived" ? "已封存，網站上看不到" : "已下架，網站上看不到", hot: true }]),
    { tab: "base", icon: "ph-folder-open-fill", text: series?.title || series?.name || readNewSeries(course.series)?.name || (course.head === "brands" ? HEAD_LABEL.brands : centerBelong(course.hosts) || "還沒有系列") },
    { tab: "who", icon: "ph-eye-fill", text: VIEW_SCOPE_LABEL[course.scope] },
    ...(list ? [] : [{ tab: "time", icon: "ph-calendar-dots-fill" as const, text: course.starts ? `${dayText(course.starts)}${course.ends ? " 起" : ""}` : filmed ? lessonDayText(filmed) : "還沒選日期" }, { tab: "enroll", icon: "ph-ticket-fill" as const, text: price }]),
  ];
  return (
    <View style={{ paddingHorizontal: sp(16), gap: sp(8), paddingBottom: sp(4) }}>
      <Press squeeze="row" disabled={!can} label="改名稱" onPress={() => desk.open.set({ on: "course", tab: "base" })} style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <Text variant="display" role="heading" aria-level={1} tone={bad ? "danger" : course.title ? "default" : "muted"} style={{ flexShrink: 1, fontSize: 25, lineHeight: 33 }}>
          {course.title || (list ? "點這裡輸入清單名稱" : "點這裡輸入課程名稱")}
        </Text>
        {can ? <Icon name="ph-pencil-simple-bold" size={19} color={c.textMuted} /> : null}
      </Press>
      <CourseUrl />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {chips.map((x) => (
          <Press key={x.tab + x.icon} disabled={!can} onPress={() => desk.open.set({ on: "course", tab: x.tab })} style={{ minHeight: sz(36), maxWidth: "100%", borderRadius: 11, paddingHorizontal: sp(11), backgroundColor: x.hot ? c.dangerSoft : c.surface, flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Icon name={x.icon} size={16} color={x.hot ? c.danger : c.accentText} />
            <Text variant="callout" bold lines={1} style={{ flexShrink: 1, color: x.hot ? c.danger : c.text }}>
              {x.text}
            </Text>
          </Press>
        ))}
      </View>
    </View>
  );
}
