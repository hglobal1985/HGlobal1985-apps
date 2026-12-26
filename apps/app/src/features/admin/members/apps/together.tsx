/** 共用功能：設定只有一份，每一款 App 都照這一份，也可以讓某一款不參加。 */
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { ErrorView, FormBlock, ListRow, Select, SkeletonRows, SwitchRow } from "@kit/ui";
import type { FeatureView } from "@shared/id-api.ts";
import { act, idGet } from "../data.ts";

const DAYS = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
const DAY_OPTIONS = DAYS.map((label, i) => ({ key: String(i), label }));
const KEEPS = Array.from({ length: 12 }, (_, i) => ({ key: String(i + 1), label: `${i + 1} 份` }));
export default function Together() {
  const { sp } = useTheme();
  const { data, fail, loading, reload } = useApi<{ list: FeatureView[] }>(idGet("features/list", {}));
  if (!data) return loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />;
  const of = (key: string) => data.list.find((x) => x.key === key);
  const [errors, backup] = [of("error_digest"), of("weekly_backup")];
  return (
    <View style={{ gap: sp(14) }}>
      {errors ? <One f={errors} hint="收下各款 App 回報的錯誤次數；在每一款 App 的頁面看這七天的。" /> : null}
      {backup ? <One f={backup} hint="繳作業、點餐這些 App 每週自己備份一次。行動大學和會員中心是每天備份，在「備份與還原」。" week /> : null}
      <FormBlock title="一直都開著的">
        <View>
          <ListRow dense icon="pulse-outline" title="網站巡檢" subtitle="每個網站打不打得開，在「系統健康」看" href="/admin/health" line />
          <ListRow dense icon="shield-checkmark-outline" title="套件安全提醒" subtitle="程式用到的套件有漏洞，GitHub 每週自動檢查並準備好更新" />
        </View>
      </FormBlock>
    </View>
  );
}
function One({ f, hint, week }: { f: FeatureView; hint: string; week?: boolean }) {
  const on = f.settings.enabled !== false;
  const num = (k: string, first: number): number => (typeof f.settings[k] === "number" ? f.settings[k] : first);
  const save = (x: object) => void act("features/save", { key: f.key, settings: { ...f.settings, ...x } });
  return (
    <FormBlock title={f.label} hint={hint}>
      <SwitchRow label={on ? "開著" : "關著"} value={on} onChange={(enabled) => save({ enabled })} />
      {week ? <Select label="星期幾做" value={String(num("weekday", 0))} options={DAY_OPTIONS} onChange={(d) => save({ weekday: Number(d) })} disabled={!on} /> : null}
      {week ? <Select label="留最近幾份" value={String(num("keep", 8))} options={KEEPS} onChange={(n) => save({ keep: Number(n) })} disabled={!on} /> : null}
      <View>
        {f.apps.map((a) => (
          <SwitchRow
            key={a.app} label={a.name} sub={[a.joined ? "" : "沒有參加", a.note].filter(Boolean).join("・") || undefined} value={on && a.joined} disabled={!on}
            onChange={(joined) => void act("features/save", { key: f.key, app: a.app, joined })}
          />
        ))}
      </View>
    </FormBlock>
  );
}
