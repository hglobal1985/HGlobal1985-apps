/** 編輯畫面共用的小零件：底線式分頁、一格一格的欄位、選單資料。 */
import { type ReactNode, useState } from "react";
import { ScrollView, View } from "react-native";
import { useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Fold, Press, SheetRow, Text, AutoFoldOff, useAutoFold } from "@kit/ui";
import { followsSeries, RULE_FIELDS, ruleWhy, type SeriesRules, withRules } from "@shared/inherit.ts";
import { canPage } from "@shared/pages/index.ts";
import type { StudioOptions } from "@shared/studio-api.ts";
import type { CourseFields } from "@shared/studio.ts";
import { UNSORTED } from "@shared/where.ts";
import { useDesk, useDoc } from "./desk.ts";

/** 系列、品牌、分類、地點、中心、獎銜、上台的人：一次拿齊，整個編輯畫面共用。 */
export const useOptions = (): StudioOptions | undefined => useApi<StudioOptions>("/studio/options", { fresh: 300 }).data;

/** 這張卡放在哪個系列、有沒有跟著它（inherit.ts）。「未分類」、還沒建立的系列沒有東西可以繼承＝null。 */
export function useFollow(): { name: string; rules: SeriesRules; on: boolean } | null {
  const id = useDoc((d) => d.course.series);
  const inherit = useDoc((d) => d.course.inherit);
  const s = useOptions()?.series.find((x) => x.id === id);
  return s && s.name !== UNSORTED ? { name: s.title || s.name, rules: s.rules, on: followsSeries(inherit, s) } : null;
}
/** 直接去改系列卡的設定（杜杜龍 2026-12-31）：系列只有一門課時，點系列會跳進課程，從這裡才走得到。只有能改系列的人有。 */
export function useSeriesDoor(): { name: string; href: string } | null {
  const id = useDoc((d) => d.course.series);
  const s = useOptions()?.series.find((x) => x.id === id);
  const may = canPage(useViewer(), "series");
  return s && may && s.name !== UNSORTED ? { name: s.title || s.name, href: `/admin/series/${s.id}` } : null;
}
export function SeriesDoor() {
  const x = useSeriesDoor();
  return x && <SheetRow icon="ph-folder-open-fill" title={`系列卡「${x.name}」的設定`} subtitle="誰能看、獎銜、誰可以下載，整個系列一起改" chevron onPress={() => go(x.href)} />;
}
/** 課程設定現在算數的樣子：跟著系列的那幾項已經換成系列的。只拿來顯示；改的是自己那一份。 */
export function useCourse(): CourseFields {
  const own = useDoc((d) => d.course);
  const f = useFollow();
  return withRules(own, f?.on ? f.rules : null);
}
/** 一個欄位的錯誤、不能改的原因。 */
export function useField(k: keyof CourseFields): { why?: string | undefined; error?: string | undefined } {
  const desk = useDesk();
  desk.course.use();
  const f = useFollow();
  const error = desk.problems.use((l) => l.find((p) => p.path === `c.${k}`)?.text);
  return { why: f?.on && RULE_FIELDS.has(k) && Object.hasOwn(f.rules, k) ? ruleWhy(f.name) : desk.whyCourse(k), error };
}

export type Tab = { key: string; label: string; /** 這一頁有填錯的地方。 */ bad?: boolean };
/** 底線式分頁：放得下就平分，放不下可以左右滑。 */
export function Tabs({ tabs, value, onChange }: { tabs: readonly Tab[]; value: string; onChange: (key: string) => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: c.border }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: sp(10) }}>
        {tabs.map((t) => {
          const on = t.key === value;
          return (
            <Press key={t.key} role="tab" aria-selected={on} onPress={() => onChange(t.key)} style={{ flexGrow: 1, minHeight: sz(46), paddingHorizontal: sp(10), alignItems: "center", justifyContent: "center" }}>
              <Text bold={on} lines={1} style={{ color: t.bad ? c.danger : on ? c.accentText : c.textMuted, fontSize: 15 }}>
                {t.label}
                {t.bad ? "・要改" : ""}
              </Text>
              <View style={{ position: "absolute", left: sp(8), right: sp(8), bottom: 0, height: 3, borderRadius: 3, backgroundColor: on ? c.accent : undefined }} />
            </Press>
          );
        })}
      </ScrollView>
    </View>
  );
}
/** 一格：上面粗體名稱、旁邊小字說明。 */
/**
 * 一組設定：標題和下面的欄位。整個分頁一個畫面放不下的時候，每一組先收起來、按標題才展開（kit 的 AutoFold）；
 * say＝收起來時寫現在是什麼，不用打開就看得到；bad＝裡面有填錯的，自己打開。
 */
export function Group({ title, hint, say, bad, right, children }: { title: string; hint?: string; say?: string; bad?: boolean; right?: ReactNode; children: ReactNode }) {
  const { c, sp } = useTheme();
  const auto = useAutoFold(true);
  const [open, setOpen] = useState(false);
  if (auto)
    return (
      <View style={{ borderBottomWidth: 1, borderBottomColor: c.border }}>
        <Fold title={title} sub={open || bad ? hint : say || hint} right={right} open={open || !!bad} onOpen={setOpen} keep>
          <AutoFoldOff>{children}</AutoFoldOff>
        </Fold>
      </View>
    );
  return (
    <View style={{ gap: sp(8) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: sp(8) }}>
          <Text variant="callout" bold>
            {title}
          </Text>
          {hint ? (
            <Text variant="caption" tone="muted">
              {hint}
            </Text>
          ) : null}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}
/** 灰色小字說明。 */
export const Hint = ({ children }: { children: ReactNode }) => (
  <Text variant="caption" tone="muted">
    {children}
  </Text>
);
