/** 預覽：這一種會員，接下來七天會看到哪幾件（還沒發布的修改也算進去）。 */
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { FormBlock, SegmentTabs, Select, SkeletonRows, Text } from "@kit/ui";
import { KIND_LABEL, KINDS, type MemberKind, ROLE_CODES, ROLE_LABEL, type RoleCode } from "@shared/member.ts";
import { dayText } from "@shared/time.ts";
import type { TaskOptions, TaskPreview, TaskSetting } from "@shared/walk/task.ts";

export function Preview({ set, o }: { set: TaskSetting; o: TaskOptions }) {
  const { c, sp } = useTheme();
  const [kind, setKind] = useState<MemberKind>("partner");
  const [rank, setRank] = useState("");
  const [unit, setUnit] = useState("");
  const [role, setRole] = useState<RoleCode | "">("");
  const [got, setGot] = useState<TaskPreview | null>(null);
  const [error, setError] = useState("");
  const partner = kind === "partner";
  const ask = useMemo(() => JSON.stringify({ set, person: { kind, rankLevel: partner ? (o.ranks.find((r) => r.code === rank)?.level ?? 0) : 0, unit: kind === "outsider" ? null : unit || o.units[0]?.id || null, roles: partner && role ? [role] : [] } }), [set, kind, rank, unit, role, o, partner]);
  useEffect(() => {
    if (!o.units.length) return;
    let on = true;
    // 連續調整時等停下來再問一次。
    const t = setTimeout(() => {
      api<TaskPreview>("POST", "/admin/tasks/preview", JSON.parse(ask)).then(
        (r) => on && (setGot(r), setError("")),
        (e) => on && setError(errorText(e)),
      );
    }, 300);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [ask, o.units.length]);
  return (
    <FormBlock title="這種會員會看到什麼" hint="接下來七天。已經看完的課、已經報名的活動，真的會員那邊會自動跳過換下一件。">
      <SegmentTabs options={KINDS.map((k) => ({ key: k, label: KIND_LABEL[k] }))} value={kind} onChange={setKind} />
      {partner ? <Select label="獎銜" placeholder="沒有獎銜" value={rank || null} options={o.ranks.map((r) => ({ key: r.code, label: r.name }))} onChange={setRank} onClear={() => setRank("")} /> : null}
      {kind !== "outsider" ? <Select label="中心" value={unit || o.units[0]?.id || null} options={o.units.map((u) => ({ key: u.id, label: u.name }))} onChange={setUnit} /> : null}
      {partner ? <Select label="職務" placeholder="沒有職務" value={role || null} options={ROLE_CODES.map((r) => ({ key: r, label: ROLE_LABEL[r] }))} onChange={setRole} onClear={() => setRole("")} /> : null}
      {error ? (
        <Text variant="callout" tone="danger">
          {error}
        </Text>
      ) : !set.on ? (
        <Text variant="callout" tone="muted">
          三件小事現在是關的，會員看不到。
        </Text>
      ) : !got ? (
        <SkeletonRows />
      ) : (
        got.days.map((d, i) => (
          <View key={d.day} style={{ flexDirection: "row", gap: sp(12), paddingVertical: sp(10), borderTopWidth: 1, borderTopColor: c.border }}>
            <Text variant="callout" bold style={{ width: sp(92) }} tone={i ? "muted" : "accent"}>
              {i ? dayText(d.day) : "今天"}
            </Text>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              {d.items.length ? d.items.map((x) => <Text key={x.id} variant="callout">{x.line}</Text>) : <Text variant="callout" tone="muted">沒有適合的</Text>}
            </View>
          </View>
        ))
      )}
    </FormBlock>
  );
}
