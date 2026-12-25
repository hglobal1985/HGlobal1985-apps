/** 大門（登入）。長相是佈景的插座，這裡只決定有什麼、按了做什麼。 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { go, leavePage } from "@kit/layers";
import { lastProvider, signIn, type Provider } from "@kit/session";
import { PROVIDERS } from "@kit/session/core.ts";
import { SkinPart } from "@kit/skin";

export default function GatePage() {
  const { back, note } = useLocalSearchParams<{ back?: string; note?: string }>();
  const [last] = useState(lastProvider);
  const [going, setGoing] = useState<Provider | null>(null);
  const pick = (via: Provider) => {
    setGoing(via);
    signIn(via, back ?? "/home");
  };
  return <SkinPart part="gate" last={last} ways={PROVIDERS} going={going} onPick={pick} onSkip={() => leavePage("/")} onHelp={() => go("/gate/help")} note={note ?? null} />;
}
