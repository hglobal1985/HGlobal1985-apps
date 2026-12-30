/**
 * 截圖（和 LINE 一樣，杜杜龍 2026-12-29）：長按一則 → 截圖 → 點另一則選範圍 → 截圖（N）→ 黑底看成品，可以畫線、分享、下載。
 * 成品每一張的最上面都有對方的大頭照、名字和第二行（杜杜龍 2026-12-30），拿出去給別人看才知道是和誰聊；返回、音量、搜尋那些按鈕不放。
 * 每一間聊天室都用這一份：part＝top 是上面那一列、bottom 是下面那一塊；中間變暗的那一層是 shot-layer。
 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLayer } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { barHeight, chatMark, shadow } from "@kit/theme/tokens.ts";
import { flashText, IconButton, Press, Spinner, Text } from "@kit/ui";
import { ROOT_LINE } from "@shared/routes.ts";
import { countOf, type Shot, spanOf } from "./shot-core.ts";
import { drawShot, type Drawn } from "./shot-paint";
import { ShotView } from "./shot-view";

/** 成品最上面那一列：大頭照（問 AI 的連紅圈和「AI」標籤）、名字、第二行。 */
export type ShotHead = { face: ReactNode; title: string };
export type ShotProps = { part: "top" | "bottom"; head: ShotHead; keys: readonly string[]; shot: Shot; onShot: (s: Shot) => void; onClose: () => void };
export default function ShotBars(props: ShotProps) {
  return props.part === "top" ? <Top {...props} /> : <Bottom {...props} />;
}
function Top({ onShot, onClose }: ShotProps) {
  const { c, sz, sp } = useTheme();
  const safe = useSafeAreaInsets();
  useLayer(true, onClose);
  return (
    <View {...({ dataSet: { bar: "top" } } as object)} style={{ backgroundColor: c.bar, boxShadow: shadow.bar, paddingTop: safe.top, zIndex: 2 }}>
      <View style={{ height: sz(barHeight), flexDirection: "row", alignItems: "center", gap: sp(4), paddingHorizontal: sp(4) }}>
        <IconButton icon="chevron-back" label="返回" size={28} color={c.text} onPress={onClose} />
        <Text role="heading" bold fixed style={{ flex: 1, fontSize: sz(18), lineHeight: sz(26) }}>
          截圖
        </Text>
        <Press label="重設範圍" onPress={() => onShot(null)} style={{ minHeight: sz(48), justifyContent: "center", paddingHorizontal: sp(12) }}>
          <Text fixed style={{ color: chatMark.reset, fontSize: sz(17), lineHeight: sz(24) }}>
            重設
          </Text>
        </Press>
      </View>
    </View>
  );
}
/** 先照真的樣子排在畫面外面，截圖的時候照著它畫（shot-paint.web.ts 找 data-shot-head）。 */
function HeadForShot({ face, title }: ShotHead) {
  const { c, sz, sp } = useTheme();
  return (
    <View aria-hidden {...({ dataSet: { shotHead: "" } } as object)} style={{ pointerEvents: "none", position: "absolute", left: 0, right: 0, top: -10_000, minHeight: sz(barHeight) + sp(8), flexDirection: "row", alignItems: "center", gap: sp(10), paddingHorizontal: sp(14), paddingVertical: sp(8), backgroundColor: c.bar }}>
      {face}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold fixed lines={1} style={{ fontSize: sz(18), lineHeight: sz(25) }}>
          {title}
        </Text>
        <Text tone="muted" fixed lines={1} style={{ fontSize: sz(13), lineHeight: sz(18) }}>
          {ROOT_LINE}
        </Text>
      </View>
    </View>
  );
}
function Bottom({ keys, shot, head }: ShotProps) {
  const { c, sz, sp } = useTheme();
  const safe = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<Drawn[] | null>(null);
  const span = spanOf(keys, shot);
  const n = countOf(keys, shot);
  const draw = async () => {
    if (busy) return;
    if (!span) return flashText("請先點一則訊息，選好範圍");
    setBusy(true);
    try {
      const got = await drawShot(keys[span[0]]!, keys[span[1]]!);
      if (got.length) setMade(got);
      else flashText("現在截不了圖，請再試一次", "bad");
    } catch (e) {
      const why = (e as Error).message;
      flashText(/[\u4e00-\u9fff]/.test(why) ? why : "現在截不了圖，請再試一次", "bad");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ backgroundColor: c.bar, boxShadow: shadow.nav, paddingHorizontal: sp(10), paddingTop: sp(10), paddingBottom: sp(10) + safe.bottom, gap: sp(8) }}>
      <Text center tone="muted" fixed style={{ fontSize: sz(13), lineHeight: sz(18) }}>
        {span ? "截圖範圍已設定" : "點一則訊息，選擇截圖範圍"}
      </Text>
      <Press label={`截圖，${n} 則`} aria-disabled={!span} onPress={() => void draw()} style={{ minHeight: sz(48), borderRadius: 8, flexDirection: "row", gap: sp(8), alignItems: "center", justifyContent: "center", backgroundColor: chatMark.shot, opacity: span ? 1 : 0.4 }}>
        {busy ? <Spinner size={18} color={c.textOnAccent} /> : null}
        <Text bold fixed style={{ color: c.textOnAccent, fontSize: sz(16), lineHeight: sz(22) }}>
          {`截圖 (${n})`}
        </Text>
      </Press>
      <HeadForShot {...head} />
      {made ? <ShotView pages={made} onClose={() => setMade(null)} /> : null}
    </View>
  );
}
