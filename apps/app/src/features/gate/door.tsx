/** 登入的那一塊：哪幾種可以用、上次用哪一種、按了去登入。大門和邀請連結的歡迎頁共用；長相是佈景的插座。 */
import { type ReactNode, useEffect, useState } from "react";
import { useApi } from "@kit/data";
import { leavePage } from "@kit/layers";
import { lastProvider, signIn, type Provider } from "@kit/session";
import { orderWays, PROVIDERS } from "@kit/session/core.ts";
import { appleFirst } from "@kit/session/old";
import { SkinPart } from "@kit/skin";

/** to＝登入以後到哪一頁。 */
export function Door({ to, note, lead }: { to: string; note?: string | null; lead?: ReactNode }) {
  // 哪幾種有開；問到之前先照同一條規則畫，問到了也不會跳。
  const { data } = useApi<{ ways: { id: Provider; label: string }[] }>("/session/ways");
  const [last] = useState(lastProvider);
  const [going, setGoing] = useState<Provider | null>(null);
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
  return <SkinPart part="gate" last={last} ways={orderWays(data?.ways?.length ? data.ways : PROVIDERS, appleFirst())} going={going} onPick={pick} onSkip={() => leavePage("/")} note={note ?? null} lead={lead} />;
}
