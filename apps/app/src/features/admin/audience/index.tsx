/**
 * 四種身分看得到什麼（杜杜龍 2026-12-25）：先選一種身分，左邊決定看得到哪些、右邊決定短影音多推什麼；一次發布。
 * 計算全部在 packages/shared/src/audience.ts、topics.ts，伺服器用同一份。
 */
import { useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { api, useApi } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { ErrorView, lazyPart, SegmentTabs, SkeletonRows } from "@kit/ui";
import { countKinds, impactCount, impactOf, type AudienceBook, type AudienceDoc, type AudiencePage } from "@shared/audience.ts";
import { WATCH_KINDS, type WatchKind } from "@shared/member.ts";
import { AdminScreen } from "../screen.tsx";
import { useDraft, type Draft } from "../setting/draft.ts";
import { SaveBar } from "../setting/save-bar.tsx";
import { KindCards, KindTools } from "./kinds.tsx";
import { AUDIENCE, type Part } from "./part.ts";
import { Reels } from "./reels.tsx";
import { See } from "./see.tsx";

const ImpactSheet = lazyPart(() => import("./impact-sheet"));
/** 兩塊並排需要的寬度。 */
const SIDE = 900;

export default function Audience() {
  const { data, fail, loading, reload } = useApi<AudiencePage>(AUDIENCE, { fresh: 0 });
  const from = useMemo(() => data && { value: { audience: data.audience, topics: data.topics } as AudienceDoc, ver: data.ver }, [data]);
  const draft = useDraft<AudienceDoc, AudiencePage["ver"]>({ path: AUDIENCE, from, send: (v, ver) => api("PUT", AUDIENCE, { ...v, ver }) });
  if (!data || !draft.value)
    return (
      <AdminScreen code="audience" onRefresh={reload}>
        {loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />}
      </AdminScreen>
    );
  return <Editor book={data.book} draft={draft as Draft<AudienceDoc> & { value: AudienceDoc; live: AudienceDoc }} reload={reload} />;
}
function Editor({ book, draft, reload }: { book: AudienceBook; draft: Draft<AudienceDoc> & { value: AudienceDoc; live: AudienceDoc }; reload: () => Promise<void> }) {
  const { sp } = useTheme();
  const { width } = useLayout();
  // 「為什麼看不到」會直接帶到那一種身分
  const start = useLocalSearchParams<{ kind?: WatchKind }>().kind;
  const [kind, setKind] = useState<WatchKind>(start && WATCH_KINDS.includes(start) ? start : "consumer");
  const [tab, setTab] = useState<"see" | "reels">("see");
  const [list, setList] = useState(false);
  const doc = draft.value;
  const counts = useMemo(() => countKinds(book, doc), [book, doc]);
  const impact = useMemo(() => (draft.dirty ? impactOf(book, draft.live, doc) : null), [book, doc, draft.live, draft.dirty]);
  const n = impact ? impactCount(impact) : 0;
  const sum = (side: "more" | "less") => (impact ? new Set(WATCH_KINDS.flatMap((k) => impact[k][side])).size : 0);
  const note = n ? [sum("more") ? `會多可以看 ${sum("more")} 堂` : "", sum("less") ? `會少 ${sum("less")} 堂` : ""].filter(Boolean).join("、") : "看得到的課沒有變，只改了短影音或還沒用到的設定";
  const part: Part = { book, doc, kind, edit: draft.set };
  const side = width >= SIDE;
  return (
    <AdminScreen
      code="audience"
      onRefresh={reload}
      footer={draft.dirty ? <SaveBar dirty saving={draft.saving} error={draft.error} save={draft.save} drop={draft.drop} note={note} onNote={n ? () => setList(true) : undefined} /> : undefined}
    >
      <KindCards kind={kind} counts={counts} onPick={setKind} />
      <KindTools {...part} dirty={draft.dirty} />
      {side ? (
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: sp(18) }}>
          <View style={{ flex: 1, minWidth: 0, gap: sp(14) }}>
            <See {...part} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: sp(14) }}>
            <Reels {...part} dirty={draft.dirty} />
          </View>
        </View>
      ) : (
        <>
          <SegmentTabs options={[{ key: "see", label: "可以看什麼" }, { key: "reels", label: "短影音多推什麼" }]} value={tab} onChange={setTab} />
          {tab === "see" ? <See {...part} /> : <Reels {...part} dirty={draft.dirty} />}
        </>
      )}
      {list && impact ? <ImpactSheet book={book} impact={impact} onClose={() => setList(false)} /> : null}
    </AdminScreen>
  );
}
