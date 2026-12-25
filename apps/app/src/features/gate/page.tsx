/** 大門（登入）。長相是佈景的插座，這裡只決定有什麼、按了做什麼。沒登入成功時伺服器帶 ?why= 回來。 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useApi } from "@kit/data";
import { leavePage } from "@kit/layers";
import { lastProvider, signIn, useSession, type Provider } from "@kit/session";
import { orderWays, PROVIDERS, WHY } from "@kit/session/core.ts";
import { appleFirst } from "@kit/session/old";
import { SkinPart } from "@kit/skin";
import { usePageTitle } from "@kit/ui/page-title";

export default function GatePage() {
  const { back, why } = useLocalSearchParams<{ back?: string; why?: string }>();
  const { state } = useSession();
  // 哪幾種有開；問到之前先照同一條規則畫，問到了也不會跳。
  const { data } = useApi<{ ways: { id: Provider; label: string }[] }>("/session/ways");
  const [last] = useState(lastProvider);
  const [going, setGoing] = useState<Provider | null>(null);
  usePageTitle("登入");
  const to = back?.startsWith("/") ? back : "/home";
  // 已經登入的人（別的分頁剛登入、按上一頁回到這裡）：直接進去。
  useEffect(() => {
    if (state === "member" || state === "unsure") leavePage(to);
  }, [state, to]);
  // 按了登入又按上一頁回來：把轉圈圈拿掉，才能再按一次。
  useEffect(() => {
    if (!going) return;
    const t = setTimeout(() => setGoing(null), 12_000);
    return () => clearTimeout(t);
  }, [going]);
  const pick = (via: Provider) => {
    setGoing(via);
    signIn(via, to);
  };
  return <SkinPart part="gate" last={last} ways={orderWays(data?.ways?.length ? data.ways : PROVIDERS, appleFirst())} going={going} onPick={pick} onSkip={() => leavePage("/")} note={(why && WHY[why]) || null} />;
}
