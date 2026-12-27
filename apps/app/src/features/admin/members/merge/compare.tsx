/** 兩個帳號並排：上面是要留下來的，每一項不一樣的選用哪一邊，最後打 ok 合併。兩邊的登入都會留著。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { PROVIDERS } from "@kit/session";
import { useLayout, useTheme } from "@kit/theme";
import { Avatar, Button, Card, CheckBox, confirmDanger, ErrorView, flashText, FormBlock, NoNameTag, Press, SkeletonRows, Text } from "@kit/ui";
import { type Identity, IDENTITY_LABEL, type MergeField, type MergePerson, type MergePlan, type MergeSide } from "@shared/id-api.ts";
import { dayText, twDay } from "@shared/time.ts";
import { act, freshId, idGet } from "../data.ts";
import { Two } from "../two.tsx";

export function Compare({ a, b }: { a: string; b: string }) {
  const { sp } = useTheme();
  const { width } = useLayout();
  const [keep, setKeep] = useState<string | null>(null);
  const { data, fail, loading, reload } = useApi<MergePlan>(idGet("merge/plan", { a, b, ...(keep ? { keep } : {}) }), { fresh: 0, keep: true });
  const [picks, setPicks] = useState<Record<string, MergeSide>>({});
  const [busy, setBusy] = useState("");
  if (!data) return loading ? <SkeletonRows count={8} /> : <ErrorView fail={fail!} onRetry={reload} />;
  const { kept, dropped } = data;
  // 換方向：每一項選的還是同一個人的那一邊
  const swap = () => {
    setPicks((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === "kept" ? "dropped" : "kept"])));
    setKeep(dropped.id);
  };
  const run = async () => {
    if (!(await confirmDanger("合併這兩個帳號？", `${dropped.name}會併進${kept.name}，兩邊的登入都能用。七天內可以拆回。`, "合併"))) return;
    setBusy("merge");
    try {
      await api("POST", "/id/merge/do", { kept: kept.id, dropped: dropped.id, picks: Object.fromEntries(data.fields.map((f) => [f.key, picks[f.key] ?? f.pick])), ok: "ok" });
      flashText("合併好了，七天內可以拆回");
      freshId();
      go(`/admin/people/${kept.id}`, "replace");
    } catch (e) {
      flashText(errorText(e), "bad");
      setBusy("");
    }
  };
  const different = async () => {
    setBusy("no");
    if (await act("dups/different", { a, b }, "記住了，不再列出來")) go("/admin/merge", "replace");
    else setBusy("");
  };
  const two = width >= 700;
  return (
    <View style={{ gap: sp(14) }}>
      <View style={{ flexDirection: two ? "row" : "column", gap: sp(10), alignItems: "stretch" }}>
        <Who p={kept} title="留下來的" main />
        <Who p={dropped} title="併進去的" />
      </View>
      <Button fullWidth variant="secondary" icon="swap-vertical-outline" label="換另一個留下來" onPress={swap} />
      {data.blocked ? (
        <Card>
          <Text tone="danger" bold>
            {data.blocked}
          </Text>
        </Card>
      ) : null}
      {data.notes.map((n) => (
        <Text key={n} tone="warning">
          {n}
        </Text>
      ))}
      <FormBlock title={data.fields.length ? "兩邊不一樣的，選要用哪一個" : "兩邊的資料都一樣"} hint={data.fields.length ? undefined : "直接合併就好。"}>
        {data.fields.map((f) => (
          <Field key={f.key} f={f} value={picks[f.key] ?? f.pick} onPick={(v) => setPicks((p) => ({ ...p, [f.key]: v }))} />
        ))}
      </FormBlock>
      <Two>
        <Button fullWidth variant="secondary" label="不是同一個人" loading={busy === "no"} disabled={!!busy} onPress={() => void different()} />
        <Button fullWidth label="合併" why={data.blocked ? "這個方向不能合併" : undefined} loading={busy === "merge"} disabled={!!busy} onPress={() => void run()} />
      </Two>
    </View>
  );
}
function Who({ p, title, main }: { p: MergePerson; title: string; main?: boolean }) {
  const { sp } = useTheme();
  const say = [p.registered ? `${dayText(twDay(Date.parse(p.since)))}加入` : "人名簿的人，還沒註冊", p.logins.length ? `用 ${[...new Set(p.logins)].map((x) => PROVIDERS.find((v) => v.id === x)?.label ?? x).join("、")} 登入` : "", p.roles ? `${p.roles} 個職務` : "", p.couple ? `配偶 ${p.couple}` : ""].filter(Boolean);
  return (
    <Card style={{ flex: 1 }} gap={8} href={`/admin/people/${p.id}`} label={p.name}>
      <Text variant="callout" bold tone={main ? "accent" : "muted"}>
        {title}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
        <Avatar name={p.name} src={p.avatar} size={54} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="headline">{p.name}</Text>
          {p.noName ? <NoNameTag /> : null}
          {say.map((x) => (
            <Text key={x} variant="callout" tone="muted">
              {x}
            </Text>
          ))}
        </View>
      </View>
    </Card>
  );
}
function Field({ f, value, onPick }: { f: MergeField; value: MergeSide; onPick: (v: MergeSide) => void }) {
  const { c, sz, sp, look } = useTheme();
  return (
    <View style={{ gap: sp(6) }}>
      <Text variant="callout" tone="muted">
        {f.label}
      </Text>
      <View style={{ flexDirection: "row", gap: sp(8) }}>
        {(["kept", "dropped"] as const).map((side) => {
          const on = value === side;
          const off = side === "dropped" && !!f.locked;
          const text = f.key === "identity" && f[side] ? IDENTITY_LABEL[f[side] as Identity] : f[side];
          return (
            <Press
              key={side} label={`${f.label}用${side === "kept" ? "留下來的" : "併進去的"}`} role="radio" aria-checked={on} disabled={off} onPress={() => onPick(side)}
              style={{ flex: 1, minWidth: 0, minHeight: sz(52), flexDirection: "row", alignItems: "center", gap: sp(8), padding: sp(10), borderRadius: look.card.radius, borderWidth: 2, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface, opacity: off ? 0.5 : 1 }}
            >
              <CheckBox on={on} />
              {f.key === "avatar" && text ? (
                <Avatar name="" src={text} size={44} />
              ) : (
                <Text variant="callout" bold={on} style={{ flex: 1 }}>
                  {text ?? "（沒有填）"}
                </Text>
              )}
            </Press>
          );
        })}
      </View>
      {f.locked ? (
        <Text variant="caption" tone="muted">
          {f.locked}
        </Text>
      ) : null}
    </View>
  );
}
