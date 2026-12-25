/** 元件展示：每個共用元件的各種樣子，改長相時在這裡看（只有本機打得開，正式站是 404）。 */
import { useLocalSearchParams } from "expo-router";
import { go } from "@kit/layers";
import { setPrefs, usePrefs } from "@kit/store";
import { Chips, lazyPart, Loading, Screen } from "@kit/ui";

const PARTS = {
  basic: { label: "字和按鈕", Part: lazyPart(() => import("./kit-basic"), <Loading />) },
  forms: { label: "填資料、面板", Part: lazyPart(() => import("./kit-forms"), <Loading />) },
  cards: { label: "卡片、清單、狀態", Part: lazyPart(() => import("./kit-cards"), <Loading />) },
  skin: { label: "佈景", Part: lazyPart(() => import("./kit-skin"), <Loading />) },
};
type Key = keyof typeof PARTS;
export default function KitPage() {
  const { part } = useLocalSearchParams<{ part?: string }>();
  const now: Key = part && part in PARTS ? (part as Key) : "basic";
  const p = usePrefs();
  const { Part } = PARTS[now];
  return (
    <Screen
      title="元件展示"
      subtitle="只有本機看得到"
      up="/me"
      top={
        <>
          <Chips scroll options={(Object.keys(PARTS) as Key[]).map((key) => ({ key, label: PARTS[key].label }))} value={now} onChange={(key) => go(`/dev/kit?part=${key}`, "replace")} />
          <Chips
            scroll
            options={[
              { key: "dark", label: "深色" },
              { key: "simple", label: "簡單畫面" },
              { key: "max", label: "字最大" },
            ]}
            many={[p.mode === "dark" ? "dark" : null, p.simple ? "simple" : null, p.size >= 2.2 ? "max" : null].filter((x) => x !== null)}
            onMany={(keys) => setPrefs({ mode: keys.includes("dark") ? "dark" : "light", simple: keys.includes("simple") || keys.includes("max"), size: keys.includes("max") ? 2.2 : keys.includes("simple") ? 1.5 : 1 })}
          />
        </>
      }
    >
      <Part />
    </Screen>
  );
}
