/** 先拿好的進度、拿不到的、每一款服務現在能不能用、存了多少、測一支、最近四十次的紀錄。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, ErrorView, Field, flashText, Fold, FormBlock, Pill, SegmentTabs, SkeletonRows, SwitchRow, Text } from "@kit/ui";
import { YT_WAYS, type YtBoard, type YtTry, type YtWay, type YtWayState } from "@shared/speech.ts";
import { sizeText } from "@shared/text.ts";
import { agoText } from "@shared/time.ts";
import { Bad } from "./bad.tsx";
import { PullCard } from "./pull.tsx";
import { idleText, keptText, waySay } from "./say.ts";
import { Sources } from "./sources.tsx";

const PATH = "/admin/yt-audio";
export function Board({ ahead, onAhead }: { /** 「先把聲音拿好」的開關（和右邊的設定一起發布）。 */ ahead: boolean; onAhead: (on: boolean) => void }) {
  const { data: b, fail, loading, reload } = useApi<YtBoard>(PATH, { fresh: 0, poll: 15 });
  if (loading && !b) return <SkeletonRows />;
  if (!b) return <ErrorView compact fail={fail!} onRetry={reload} />;
  const [on, off] = [b.ways.filter((w) => w.on), b.ways.filter((w) => !w.on)];
  return (
    <>
      <PullCard p={b.pull}>
        <SwitchRow label="先把聲音拿好" sub={ahead ? "不等 AI：AI 的額度用完、暫停，這裡照樣一支一支拿。拿好的影片，關掉螢幕也能聽" : "關著：輪到要轉文字的那一支，才去拿它的聲音"} value={ahead} onChange={onAhead} />
      </PullCard>
      {b.bad.length ? <Bad list={b.bad} /> : null}
      <FormBlock title="正在用的服務">
        <View>
          {on.map((w, i) => (
            <Way key={w.way} w={w} line={i < on.length - 1} />
          ))}
        </View>
        {off.length ? (
          <Text variant="caption" tone="muted">
            {`沒有在用：${off.map(idleText).join("、")}。要用的話，到「怎麼拿」改「用哪一款」。`}
          </Text>
        ) : null}
      </FormBlock>
      <Sources />
      <Card gap={4}>
        <Text bold>{b.kept.n ? `存了 ${b.kept.n} 支的聲音，共 ${sizeText(b.kept.bytes)}` : "還沒有存聲音"}</Text>
        <Text variant="callout">{keptText(b.kept)}</Text>
        <Text variant="callout" tone="muted">
          永遠留著：以後重轉、關螢幕聽，都不用再去 YouTube 拿一次。
        </Text>
      </Card>
      <Test key={on[0]?.way} first={(on.find((w) => !w.missing) ?? on[0] ?? b.ways[0]!).way} />
      <Fold title="最近試的" count={b.tries.length} defaultOpen>
        <View>
          {b.tries.length ? null : <Text tone="muted">還沒有紀錄。</Text>}
          {b.tries.map((t) => (
            <Try key={t.id} t={t} />
          ))}
        </View>
      </Fold>
    </>
  );
}
function Way({ w, line }: { w: YtWayState; line: boolean }) {
  const { c, sp } = useTheme();
  const say = waySay(w);
  return (
    <View style={{ gap: 2, paddingVertical: sp(10), borderBottomWidth: line ? 1 : 0, borderColor: c.border }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8), alignItems: "center", justifyContent: "space-between" }}>
        <Text bold>{YT_WAYS[w.way]}</Text>
        <Pill label={say.label} tone={say.tone} />
      </View>
      <Text variant="callout" tone={say.tone === "danger" ? "danger" : "muted"}>
        {say.note}
      </Text>
    </View>
  );
}
/** first＝正在用的那一款：平常要測的就是它。 */
function Test({ first }: { first: YtWay }) {
  const [url, setUrl] = useState("");
  const [way, setWay] = useState<YtWay>(first);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await api("POST", `${PATH}/test`, { url, way });
      flashText("開始試了，幾分鐘後看下面的紀錄");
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
