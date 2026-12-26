/** 容量：用了多少、怎麼算出來的、各獎銜和年資的表；「永久保存」那一條。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { flashText, Fold, Icon, Press, ProgressRing, Text } from "@kit/ui";
import { bytesText, gbText, type LockerInfo, type LockerOptions } from "@shared/locker.ts";

/** 深綠底的一條；點了看完整的說明。 */
export function Forever() {
  const { c, sp } = useTheme();
  return (
    <Press squeeze="row" label="檔案永久保存，永遠不會過期。看說明" onPress={() => flashText("LINE 聊天室的照片、影片、檔案放久了會過期打不開。存進雲端檔案就永遠都在，隨時找得到、分享得出去。")} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: 48, borderRadius: 14, paddingHorizontal: sp(14), backgroundColor: c.accent }}>
      <Icon name="infinite" size={24} color={c.textOnAccent} />
      <Text bold tone="onAccent" style={{ flex: 1 }}>
        永久保存，永不過期
      </Text>
      <Icon name="information-circle-outline" size={22} color={c.textOnAccent} />
    </Press>
  );
}

const GB = 1024 ** 3;
/** 這一櫃用了多少、還剩多少。 */
export function QuotaRing({ info }: { info: LockerInfo }) {
  const { c, sp } = useTheme();
  const q = info.quota;
  const max = (q?.gb ?? 0) * GB;
  const part = max ? info.bytes / max : 0;
  const pct = part > 0 && part < 0.01 ? "不到 1%" : `${Math.round(part * 100)}%`;
  const line = !q || q.gb === null ? (q?.from === "none" ? "你的獎銜目前還沒有對應的容量" : "上限暫時查不到（會員中心沒有回應），稍後再打開就會顯示") : q.gb === 0 ? "不限容量" : `上限 ${gbText(q.gb)}・還剩 ${bytesText(Math.max(0, max - info.bytes))}`;
  const how = q?.from === "given" ? "管理員為你特別指定的容量" : q?.from === "rank" && q.bonus ? `獎銜 ${gbText(q.base ?? 0)} ＋ 年資第 ${q.level} 級累計獎勵 ${gbText(q.bonus)} ＝ ${gbText(q.gb ?? 0)}` : "";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(14) }}>
      <ProgressRing value={part} size={76} stroke={8} color={part > 0.9 ? c.danger : c.accent} label={`已用 ${pct}`}>
        <Text fixed bold style={{ fontSize: 13, lineHeight: 17 }}>
          {max ? pct : "∞"}
        </Text>
      </ProgressRing>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" bold>{`已用 ${bytesText(info.bytes)}`}</Text>
        <Text tone="muted">{line}</Text>
        {how ? <Text variant="caption" tone="muted">{how}</Text> : null}
      </View>
    </View>
  );
}

function Rows({ rows }: { rows: readonly (readonly [string, string])[] }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ paddingBottom: sp(8) }}>
      {rows.map(([a, b]) => (
        <View key={a} style={{ flexDirection: "row", justifyContent: "space-between", gap: sp(10), paddingVertical: sp(8), borderBottomWidth: 1, borderColor: c.border }}>
          <Text style={{ flexShrink: 1 }}>{a}</Text>
          <Text bold>{b}</Text>
        </View>
      ))}
    </View>
  );
}
export const TierRows = ({ o }: { o: LockerOptions }) => <Rows rows={o.tiers.map((t) => [t.name, gbText(t.gb)] as const)} />;
/** 各獎銜、年資的容量，收起來放。 */
export function QuotaFolds({ o, open }: { o: LockerOptions; open?: boolean }) {
  const { sp } = useTheme();
  return (
    <View>
      <Fold title="各獎銜的容量" icon="ribbon-outline" defaultOpen={open}>
        <TierRows o={o} />
      </Fold>
      {o.bonus.length ? (
        <Fold title="年資等級的雲端容量獎勵" icon="gift-outline">
          <Text tone="muted" style={{ paddingBottom: sp(4) }}>
            首次達到該等級，就加上這些容量，一級一級累加；不限容量的獎銜不另外加。
          </Text>
          <Rows rows={o.bonus.map((b) => [b.from === b.to ? `第 ${b.from} 級` : `第 ${b.from}～${b.to} 級，每一級`, `＋${gbText(b.gb)}（累計 ${gbText(b.sum)}）`] as const)} />
        </Fold>
      ) : null}
    </View>
  );
}
