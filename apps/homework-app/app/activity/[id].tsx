import { useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import type { ActivityView } from "@homework/contract";
import { rememberActivity } from "@/farm/ada-dock";
import { AdaHome } from "@/farm/ada-home";
import { useApplyTheme } from "@/farm/themes";
import { useData } from "@/state/session";
import { Loading, Screen, LoadFail } from "@/kit";

/** 作業的花園首頁（杜杜龍 2026-12-02）：不分學員或班主任，一律是「中央花園」（藍天、建築物、一塊塊花圃）；舊版的田地清單頁已永久刪除。 */
export default function ActivityPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: v, error } = useData<ActivityView>(`/activities/${id}`);
  useApplyTheme(v?.activity.theme);
  useEffect(() => {
    if (v) rememberActivity(id);
  }, [v, id]);
  if (!v) return <Screen title="作業">{error ? <LoadFail message={error} /> : <Loading />}</Screen>;
  return <AdaHome v={v} />;
}
