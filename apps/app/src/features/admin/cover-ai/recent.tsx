/** 最近挑的：每一支五張，點一張就換；換過的之後不會再自動換。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Card, EmptyState, flashText, Menu, Pill, Press, SkeletonRows, Text } from "@kit/ui";
import type { CoverPick } from "@shared/cover-ai.ts";
import { clock, whenText } from "@shared/time.ts";
import { Tile } from "../../studio/cover-tile.tsx";
import { BASE } from "./part.ts";

export function Recent({ list }: { list: readonly CoverPick[] | undefined }) {
  const { sp } = useTheme();
  if (!list) return <SkeletonRows />;
  if (!list.length) return <EmptyState icon="ph-sparkle" title="還沒有挑過" body="新加的影片挑好以後會出現在這裡。" />;
  return (
    <View style={{ gap: sp(12) }}>
      <Text variant="headline">最近挑的</Text>
      {list.map((x) => (
        <One key={x.target} x={x} />
      ))}
    </View>
  );
}
function One({ x }: { x: CoverPick }) {
  const { sp } = useTheme();
  const [now, setNow] = useState({ at: x.chosen, manual: x.manual });
  const send = async (path: string, body: object, say: string) => {
    try {
      await api("POST", `${BASE}/${path}`, body);
      flashText(say, "good");
      if (path === "again") void refresh(BASE);
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    }
  };
  const use = async (at: number) => {
    const old = now;
    setNow({ at, manual: true });
    if (!(await send("use", { target: x.target, at }, "封面換好了"))) setNow(old);
  };
  const best = x.items[now.at];
  return (
    <Card gap={8}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <Press squeeze="row" disabled={!x.path} label={x.title} role="link" onPress={() => x.path && go(x.path)} style={{ flex: 1, minWidth: 0 }}>
          <Text variant="callout" bold lines={2}>
            {x.title}
          </Text>
          <Text variant="caption" tone="muted" lines={1}>
            {`${x.sub}・${whenText(x.at)}`}
          </Text>
        </Press>
        {x.state === "fail" ? <Pill label="沒挑成" tone="warning" /> : now.manual ? <Pill label="自己選的" /> : null}
        <Menu label={`「${x.title}」的更多動作`} items={[{ label: "重挑這一支", icon: "ph-arrow-counter-clockwise-bold", onPress: () => void send("again", { target: x.target }, "排到最前面了，約 1～2 分鐘") }]} />
      </View>
      {x.items.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", margin: -4 }}>
          {x.items.map((p, i) => (
            <Tile key={p.pic} on={i === now.at} label={`${clock(Math.floor(p.sec))}・${p.score} 分`} src={p.pic} off={false} onPress={() => void use(i)} />
          ))}
        </View>
      ) : null}
      {best?.why || x.note ? (
        <Text variant="caption" tone="muted">
          {[x.state === "done" && best?.why ? `AI 說：${best.why}` : "", x.note].filter(Boolean).join("・")}
        </Text>
      ) : null}
    </Card>
  );
}
