/**
 * AI 次數的表（後台「AI 使用次數」和「問 AI › 次數」共用，keys＝這一頁管哪幾種）：每一級獎銜一天可以用幾次，也可以單獨給某一位。
 * 獎銜一級一列、AI 功能一種一欄；手機一次看一種，電腦四種並排。
 */
import { useMemo, useState, type ReactNode } from "react";
import { api, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useLayout, useTheme } from "@kit/theme";
import { Chips, ErrorView, Icon, Press, SkeletonRows, Text } from "@kit/ui";
import type { AiUse, AiUseRules, AiUsesView } from "@shared/ai.ts";
import { AdminScreen } from "../screen.tsx";
import { useDraft } from "../setting/draft.ts";
import { SaveBar } from "../setting/save-bar.tsx";
import { Extras } from "./extras.tsx";
import { AI_USES_AT, SHORT } from "./part.ts";
import { Table } from "./table.tsx";

/** 四種並排需要的寬度（平板的字比較大，要更寬）。 */
const WIDE = 900;

type Props = { code: string; title?: string; up?: string; keys: readonly AiUse[]; /** 放在表的上面。 */ children?: ReactNode };
export function UsesPage({ code, title, up, keys, children }: Props) {
  const { data, fail, loading, reload } = useApi<AiUsesView>(AI_USES_AT, { fresh: 0 });
  const from = useMemo(() => data && { value: data.rules, ver: data.ver }, [data]);
  const d = useDraft<AiUseRules, number>({ path: AI_USES_AT, from, send: (change, ver) => api("PUT", AI_USES_AT, { change, ver }) });
  const [use, setUse] = useState<AiUse>(keys[0]!);
  const { sp, sz } = useTheme();
  const wide = useLayout().width >= sz(WIDE);
  const { value, live } = d;
  const uses = keys.flatMap((k) => (data?.uses ?? []).filter((u) => u.key === k));
  const changed = data && value && live ? data.uses.filter((u) => JSON.stringify(value[u.key]) !== JSON.stringify(live[u.key])) : [];
  return (
    <AdminScreen code={code} title={title} up={up} onRefresh={reload} footer={d.dirty ? <SaveBar dirty saving={d.saving} error={d.error} save={d.save} drop={d.drop} note={`改了${changed.map((u) => `「${SHORT[u.key]}」`).join("")}`} /> : undefined}>
      {data && value ? (
        <>
          {children}
          {wide ? null : <Chips scroll options={uses.map((u) => ({ key: u.key, label: SHORT[u.key] }))} value={use} onChange={setUse} />}
          <Table uses={wide ? uses : uses.filter((u) => u.key === use)} ranks={data.ranks} rules={value} set={(key, next) => d.set((old) => ({ ...old, [key]: next }))} />
          <Press squeeze="row" onPress={() => go("/admin/ai")} style={{ flexDirection: "row", alignItems: "center", gap: sp(6), paddingHorizontal: sp(4) }}>
            <Text variant="caption" tone="muted" style={{ flex: 1 }}>
              全部的人加起來，每天還有一個總上限，在「AI 中心」設定；總上限滿了，就算還有次數也要等明天。
            </Text>
            <Icon name="chevron-forward" size={16} />
          </Press>
          <Extras view={data} rules={live ?? value} keys={keys} />
        </>
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <ErrorView fail={fail!} onRetry={reload} />
      )}
    </AdminScreen>
  );
}
