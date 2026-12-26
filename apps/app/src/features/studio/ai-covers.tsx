/** 這支影片 AI 挑的五張：點一張就用那一格（跟著課程一起發布）；不滿意可以請 AI 再挑一次。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, flashText, Spinner, Text } from "@kit/ui";
import type { LessonPicks } from "@shared/cover-ai.ts";
import { clock } from "@shared/time.ts";
import { Tile } from "./cover-tile.tsx";

type Props = { id: string; /** 現在用的那一秒。 */ sec: number | null; off: boolean; onPick: (sec: number) => void };
export function AiCovers({ id, sec, off, onPick }: Props) {
  const { c, sp } = useTheme();
  const path = `/studio/lessons/${id}/picks`;
  const [asked, setAsked] = useState(false);
  const { data, reload } = useApi<LessonPicks>(path, { fresh: 0, ...(asked ? { poll: 15 } : {}) });
  if (!data) return null;
  const wait = data.state === "wait";
  const ask = async () => {
    try {
      await api("POST", path);
      setAsked(true);
      void reload();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  return (
    <View style={{ gap: sp(6) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: 36 }}>
        <Text variant="callout" bold style={{ flex: 1 }}>
          AI 挑的
        </Text>
        {wait ? (
          <>
            <Spinner color={c.accent} />
            <Text variant="caption" tone="muted">
              正在挑，約 1～2 分鐘
            </Text>
          </>
        ) : (
          <Button size="small" variant="ghost" icon="ph-sparkle" label={data.items.length ? "再挑一次" : "請 AI 挑五張"} disabled={off || !!data.off} why={data.off} onPress={() => void ask()} />
        )}
      </View>
      {data.items.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", margin: -4 }}>
          {data.items.map((x) => (
            <Tile key={x.sec} on={sec !== null && Math.abs(sec - x.sec) < 0.05} label={`${clock(Math.floor(x.sec))}・${x.score} 分`} src={x.pic} off={off} onPress={() => onPick(x.sec)} />
          ))}
        </View>
      ) : wait ? null : (
        <Text variant="caption" tone="muted">
          {data.state === "fail" ? `上次沒挑成：${data.note}` : "AI 會抽幾格畫面，挑出最好看的五張。"}
        </Text>
      )}
    </View>
  );
}
