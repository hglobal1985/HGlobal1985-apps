/** 系列往下帶的設定（杜杜龍 2026-12-30）：底下打勾「繼承」的卡都照這裡，不用一張一張改。固定哪幾組由他開；沒固定的，每張卡自己設。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Check, Field, FormBlock, Select, SwitchRow, Text } from "@kit/ui";
import { downloadPicks, lookPicks } from "@shared/gate-download.ts";
import { VIEW_SCOPE_LABEL, type ViewScope } from "@shared/gate.ts";
import { type RuleGroup, RULE_GROUPS, type SeriesRules } from "@shared/inherit.ts";
import { LIMITS } from "@shared/studio.ts";
import { Hint, useOptions } from "../../studio/parts.tsx";
import { KindSwitches } from "../../studio/who.tsx";

/** 剛打開一組時先帶的樣子。 */
const START: Record<RuleGroup, SeriesRules> = {
  scope: { scope: "all" },
  rank: { minRank: "none", presidentOk: true },
  look: { look: "" },
  download: { download: "", downloadEnrolled: false },
  place: { location: "", noLocation: false, online: false },
  dates: { showDates: true },
};
const SITE = "site";
export function Rules({ rules, set, path, n }: { rules: SeriesRules; set: (r: SeriesRules) => void; path: string; /** 幾張卡打勾繼承。 */ n: number }) {
  const { sp } = useTheme();
  const o = useOptions();
  const put = (patch: SeriesRules) => set({ ...rules, ...patch });
  const has = (g: (typeof RULE_GROUPS)[number]) => g.fields.every((f) => Object.hasOwn(rules, f));
  const flip = (g: (typeof RULE_GROUPS)[number], on: boolean) => (on ? put(START[g.key]) : set(Object.fromEntries(Object.entries(rules).filter(([k]) => !(g.fields as readonly string[]).includes(k))) as SeriesRules));
  const inside: Record<RuleGroup, React.ReactNode> = {
    scope: <Select label="誰可以看" value={rules.scope ?? "all"} options={(Object.keys(VIEW_SCOPE_LABEL) as ViewScope[]).map((k) => ({ key: k, label: VIEW_SCOPE_LABEL[k] }))} onChange={(scope) => put({ scope })} />,
    rank: (
      <>
        <Select label="最低獎銜" value={rules.minRank && rules.minRank !== "none" ? rules.minRank : null} options={(o?.ranks ?? []).map((r) => ({ key: r.code, label: `${r.name}以上` }))} placeholder="不限" onChange={(minRank) => put({ minRank })} onClear={() => put({ minRank: "none" })} />
        {rules.minRank && rules.minRank !== "none" ? <SwitchRow label="會長不受獎銜限制" value={!!rules.presidentOk} onChange={(presidentOk) => put({ presidentOk })} /> : null}
      </>
    ),
    look: <Select label="誰可以打開附件" value={rules.look || "guest"} options={lookPicks(o?.ranks ?? [])} onChange={(v) => put({ look: v === "guest" ? "" : v })} />,
    download: (
      <>
        <Select label="誰可以下載附件" value={rules.download || SITE} options={[{ key: SITE, label: `照全站的設定${o ? `（${o.download}）` : ""}` }, ...downloadPicks(o?.ranks ?? [])]} onChange={(v) => put({ download: (v === SITE ? "" : v) as NonNullable<SeriesRules["download"]> })} />
        <SwitchRow label="報名通過的人也可以下載" value={!!rules.downloadEnrolled} onChange={(downloadEnrolled) => put({ downloadEnrolled })} />
      </>
    ),
    place: (
      <>
        <SwitchRow label="線上" value={!!rules.online} onChange={(online) => put({ online })} />
        {rules.online ? null : <Field label="地點" value={rules.location ?? ""} onChange={(location) => put({ location })} max={LIMITS.location} clearable placeholder="例如：台北總部 5 樓" />}
        {rules.online ? null : <SwitchRow label="網站上不顯示地點" value={!!rules.noLocation} onChange={(noLocation) => put({ noLocation })} />}
      </>
    ),
    dates: <SwitchRow label="教材顯示日期" sub="每一筆寫是哪一天的" value={!!rules.showDates} onChange={(showDates) => put({ showDates })} />,
  };
  return (
    <FormBlock title="給底下的卡繼承的設定" hint={`現在有 ${n} 張卡跟著。打勾的項目整個系列一起改；沒打勾的，每張卡自己設。費用、邀請碼、日期一直是每張卡自己的。`}>
      <Text variant="callout" bold>
        四種身分
      </Text>
      <KindSwitches series path={`${path}/kinds`} scope={rules.scope ?? "all"} />
      {RULE_GROUPS.map((g) => (
        <View key={g.key} style={{ gap: sp(8) }}>
          <Check label={g.label} sub={has(g) ? undefined : "每張卡自己設"} value={has(g)} onChange={(on) => flip(g, on)} />
          {has(g) ? <View style={{ paddingLeft: sp(12), gap: sp(8) }}>{inside[g.key]}</View> : null}
        </View>
      ))}
      <Hint>四種身分按了馬上生效；其他的按「發布」才生效。取消繼承的卡，會回到它自己原本的設定。</Hint>
    </FormBlock>
  );
}
