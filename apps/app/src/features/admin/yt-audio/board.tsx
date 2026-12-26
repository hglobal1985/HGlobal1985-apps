/** 三款服務的狀態、存了多少聲音、測一支、最近四十次的紀錄。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, ErrorView, Field, flashText, Fold, FormBlock, Pill, SegmentTabs, SkeletonRows, Text } from "@kit/ui";
import { YT_WAYS, type YtBoard, type YtTry, type YtWay, type YtWayState } from "@shared/speech.ts";
import { sizeText } from "@shared/text.ts";
import { agoText, whenText } from "@shared/time.ts";
import { Lamp } from "../parts/lamp.tsx";

const PATH = "/admin/yt-audio";
export function Board() {
  const { sp } = useTheme();
  // 剛按過測試的十分鐘內，每 15 秒看一次結果出來了沒有。
  const [until, setUntil] = useState(0);
  const { data: b, fail, loading, reload } = useApi<YtBoard>(PATH, { fresh: 0, poll: until ? 15 : undefined });
  if (loading && !b) return <SkeletonRows />;
  if (!b) return <ErrorView compact fail={fail!} onRetry={reload} />;
  return (
    <>
      <FormBlock title="現在能不能用">
        <View>
          {b.ways.map((w, i) => (
            <Way key={w.way} w={w} line={i < b.ways.length - 1} />
          ))}
        </View>
      </FormBlock>
      <Card gap={4}>
        <Text bold>{`存了 ${b.kept.n} 支的聲音，共 ${sizeText(b.kept.bytes)}`}</Text>
        <Text variant="callout" tone="muted">
          永遠留著：以後重轉、背景播放都不用再去 YouTube 拿一次。
        </Text>
      </Card>
      <Test
        onSent={() => {
          setUntil(Date.now());
          setTimeout(() => setUntil(0), 600_000);
        }}
      />
      <Fold title="最近試的" count={b.tries.length} defaultOpen>
        <View>
          {b.tries.length ? null : <Text tone="muted">還沒有紀錄。</Text>}
          {b.tries.slice(0, 40).map((t) => (
            <Try key={t.id} t={t} />
          ))}
        </View>
      </Fold>
      <View style={{ height: sp(2) }} />
    </>
  );
}
/** 用了幾次：「今天 3／50 次」；沒有上限的只寫用了幾次。 */
const used = (label: string, n: number, cap: number, unit: string): string => `${label} ${n}${cap ? `／${cap}` : ""} ${unit}`;
function Way({ w, line }: { w: YtWayState; line: boolean }) {
  const { c, sp } = useTheme();
  const state = w.missing ? "bad" : !w.on ? "unknown" : w.restUntil ? "warn" : "ok";
  const unit = w.way === "mp36" ? "點" : "次";
  const why = w.missing || (!w.on ? "設定成只用另一款" : w.restUntil ? `${w.why}，${whenText(w.restUntil)} 恢復` : "可以用");
  return (
    <View style={{ flexDirection: "row", gap: sp(10), alignItems: "center", paddingVertical: sp(10), borderBottomWidth: line ? 1 : 0, borderColor: c.border }}>
      <Lamp state={state} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text bold>{YT_WAYS[w.way]}</Text>
        <Text variant="callout" tone={state === "bad" ? "danger" : "muted"}>
          {why}
        </Text>
        <Text variant="caption" tone="muted">
          {[w.dayCap || !w.monthCap ? used("今天", w.today, w.dayCap, unit) : "", used("這個月", w.month, w.monthCap, unit)].filter(Boolean).join("・")}
        </Text>
      </View>
    </View>
  );
}
function Test({ onSent }: { onSent: () => void }) {
  const [url, setUrl] = useState("");
  const [way, setWay] = useState<YtWay>("catcher");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await api("POST", `${PATH}/test`, { url, way });
      flashText("開始試了，幾分鐘後看下面的紀錄");
      onSent();
      void refresh(PATH);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  return (
    <FormBlock title="測一支看看" hint="真的去拿一次，會用掉一次額度。">
      <View style={{ gap: 10 }}>
        <Field kind="url" value={url} onChange={setUrl} placeholder="貼 YouTube 影片網址" />
        <SegmentTabs options={(Object.keys(YT_WAYS) as YtWay[]).map((key) => ({ key, label: { catcher: "繁星捕手", mp36: "YouTube MP3", gapi: "第三款" }[key] }))} value={way} onChange={setWay} />
        <Button fullWidth variant="secondary" loading={busy} disabled={!url.trim()} label="開始測試" onPress={() => void go()} />
      </View>
    </FormBlock>
  );
}
function Try({ t }: { t: YtTry }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ paddingVertical: sp(9), gap: sp(3), borderBottomWidth: 1, borderColor: c.border }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <Text variant="callout" bold lines={1} style={{ flex: 1 }}>
          {t.title || t.video}
        </Text>
        <Pill label={t.ok ? "拿到了" : "沒拿到"} tone={t.ok ? "success" : "danger"} />
      </View>
      <Text variant="caption" tone="muted">
        {[YT_WAYS[t.way], t.bytes ? sizeText(t.bytes) : "", t.seconds ? `花 ${t.seconds} 秒` : "", agoText(t.at)].filter(Boolean).join("・")}
      </Text>
      {t.note ? <Text variant="callout">{t.note}</Text> : null}
    </View>
  );
}
