/** 人名關聯規則：上面是系統自己怎麼判斷（只能看），下面是自己加的特殊關聯詞（同一個人的中文名、英文名、稱呼）。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { useUnsaved } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, ErrorView, Field, flashText, FormBlock, SkeletonRows, Text, undoBar } from "@kit/ui";
import type { Saved } from "@shared/id-api.ts";
import { AdminScreen } from "../../screen.tsx";
import { Cols } from "../../setting/cols.tsx";
import { freshId, idGet } from "../data.ts";
import { readRules, RULES, WHERE, writeRules } from "./rules.ts";

export default function NameRules() {
  const { data, fail, loading, reload } = useApi<{ name_rules: string[][] }>(idGet("settings/list", {}));
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const was = data ? writeRules(data.name_rules) : "";
  const now = text ?? was;
  const { groups, alone } = readRules(now);
  const dirty = !!data && writeRules(groups) !== was;
  const save = async (): Promise<boolean> => {
    setBusy(true);
    try {
      const r = await api<Saved>("POST", "/id/settings/save", { key: "name_rules", value: groups });
      await reload();
      setText(null);
      if (r.undo) undoBar(r.undo, () => (setText(null), freshId()));
      else flashText(`存好 ${groups.length} 組`);
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    } finally {
      setBusy(false);
    }
  };
  useUnsaved(dirty, { save, discard: () => setText(null) });
  return (
    <AdminScreen code="name-rules" onRefresh={reload} footer={dirty ? <Button fullWidth label="儲存" loading={busy} onPress={() => void save()} /> : undefined}>
      <Cols
        left={
          <FormBlock title="系統自己怎麼判斷" hint={WHERE}>
            {RULES.map((r, i) => (
              <Rule key={r.title} n={i + 1} r={r} />
            ))}
          </FormBlock>
        }
        right={
          loading ? (
            <SkeletonRows />
          ) : !data ? (
            <ErrorView fail={fail!} onRetry={reload} />
          ) : (
            <FormBlock title="特殊關聯詞" hint="系統判斷不出來的同一個人：中文名、英文名、稱呼。一行一組，用＝隔開。">
              <Field label="" multiline rows={12} value={now} onChange={setText} placeholder={"王範例＝Wang＝王老師\n林示範＝Lin"} />
              <Text variant="callout" tone="muted">
                {groups.length ? `共 ${groups.length} 組` : "還沒有加"}
              </Text>
              {alone.length ? (
                <Text variant="callout" tone="warning">
                  這幾行只有一個名字，不會存：{alone.slice(0, 5).join("、")}
                </Text>
              ) : null}
            </FormBlock>
          )
        }
      />
    </AdminScreen>
  );
}
function Rule({ n, r }: { n: number; r: (typeof RULES)[number] }) {
  const { sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: sp(10) }}>
      <Text variant="headline" tone="accent">
        {n}
      </Text>
      <View style={{ flex: 1, gap: 2 }}>
        <Text bold>{r.title}</Text>
        <Text variant="callout" tone="muted">
          {r.body}
        </Text>
        <Text variant="callout" tone="accent">
          {r.eg}
        </Text>
      </View>
    </View>
  );
}
