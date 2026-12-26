/** 審核中心和獎銜：總部看全部，審核員和會長看自己中心的。只有「退回」和「通過」，系統不會自己按。 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useViewer } from "@kit/session";
import { ErrorView, flashText, SegmentTabs, SkeletonRows, SwitchRow } from "@kit/ui";
import type { Review, TodayCount } from "@shared/id-api.ts";
import { isHq, isSuper } from "@shared/member.ts";
import { AdminScreen } from "../../screen.tsx";
import { freshId } from "../data.ts";
import { History } from "./history.tsx";
import { useLegacy } from "./legacy.tsx";
import { byMember } from "./asks.ts";
import { useWaiting, WAITING } from "./waiting.tsx";

type Tab = "wait" | "history" | "legacy";
export default function Reviews() {
  const viewer = useViewer();
  const hq = !!viewer && isHq(viewer);
  const asked = useLocalSearchParams<{ tab?: string }>().tab;
  const [tab, setTab] = useStay<Tab>("tab", asked === "history" || asked === "legacy" ? asked : "wait");
  const { data, fail, loading, reload } = useApi<{ list: Review[] }>(WAITING, { poll: 60 });
  const { data: count } = useApi<TodayCount>("/id/today/count");
  const n = data ? byMember(data.list).length : 0;
  const legacy = count?.legacy ?? 0;
  const wait = useWaiting(data?.list ?? []);
  const old = useLegacy(tab === "legacy");
  return (
    <AdminScreen code="reviews" onRefresh={() => Promise.all([reload(), refresh("/id/")])} footer={tab === "wait" ? wait.footer : tab === "legacy" ? old.footer : undefined}>
      <SegmentTabs<Tab>
        value={tab}
        onChange={setTab}
        options={[{ key: "wait", label: "等你按", count: n }, { key: "history", label: "審過的" }, ...(hq && (legacy || tab === "legacy") ? [{ key: "legacy" as const, label: "沒按過的", count: legacy }] : [])]}
      />
      {tab === "history" ? <History /> : tab === "legacy" ? old.body : loading ? <SkeletonRows /> : !data ? <ErrorView fail={fail!} onRetry={reload} /> : wait.body}
      {tab === "wait" && viewer && isSuper(viewer) ? <Consumers /> : null}
    </AdminScreen>
  );
}
/** 會員消費者平常不用審（杜杜龍定的）；想先看過再開，就打開這個。 */
function Consumers() {
  const { data, reload } = useApi<{ consumer_review: boolean }>("/id/settings/list");
  const [now, setNow] = useState<boolean | null>(null);
  if (!data) return null;
  const on = now ?? data.consumer_review;
  const set = async (value: boolean) => {
    setNow(value);
    try {
      const r = await api<{ released?: number }>("POST", "/id/settings/save", { key: "consumer_review", value });
      flashText(value ? "之後的會員消費者要先審核" : r.released ? `不用審了，等著的 ${r.released} 位也放行了` : "會員消費者不用審了");
      freshId();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    await reload();
    setNow(null);
  };
  return <SwitchRow icon="cart-outline" label="會員消費者要先審核" sub={on ? "開著：選「安麗會員消費者」的人，要你按通過才能用" : "關著：選「安麗會員消費者」的人，馬上就能用"} value={on} onChange={(v) => void set(v)} />;
}
