/** 影片封面：抓好了幾支、哪幾支抓不到（可以再試）；縮圖的格式、畫質和每月上限。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, flashText, FormBlock, IconButton, Press, ProgressBar, SegmentTabs, Skeleton, Stepper, SwitchRow, Text } from "@kit/ui";
import type { CoverRulesBoard } from "@shared/cover-ai.ts";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";

const BASE = "/admin/cover-rules";
type Thumbs = { on: boolean; format: "webp" | "jpeg" | "avif"; quality: number; monthly: number; albumPct: number };
export default function CoverRules() {
  const { data: b, reload } = useApi<CoverRulesBoard>(BASE, { fresh: 0 });
  return (
    <SettingPage<Thumbs> code="cover-rules" group="covers" onRefresh={() => void reload()}>
      {(v, set) => (
        <Cols
          left={
            <>
              <Order />
              {b ? <Stills b={b} onDone={reload} /> : <Skeleton height={200} />}
            </>
          }
          right={
            <FormBlock title="縮圖" hint="卡片上的圖會先縮小再給手機看，開得比較快、比較省流量">
              <SwitchRow label="卡片用縮小的圖" value={v.on} onChange={(on) => set({ on })} />
              {b ? <Used b={b} /> : null}
              <Stepper label="每個月最多新做" value={v.monthly} min={0} max={100_000} step={500} unit="張" hint="Cloudflare 每個月免費 5,000 張；用完就先給原圖，下個月再繼續" onChange={(monthly) => set({ monthly })} />
              <Stepper label="相簿最多用掉" value={v.albumPct} min={0} max={100} step={5} unit="%" hint="剩下的留給課程封面" onChange={(albumPct) => set({ albumPct })} />
              <View style={{ gap: 6 }}>
                <Text variant="callout" bold>
                  格式
                </Text>
                <SegmentTabs options={[{ key: "webp", label: "WebP" }, { key: "avif", label: "AVIF" }, { key: "jpeg", label: "JPEG" }]} value={v.format} onChange={(k) => set({ format: k as Thumbs["format"] })} />
              </View>
              <Stepper label="畫質" value={v.quality} min={30} max={95} step={5} hint="數字越小，檔案越小。改了格式或畫質，縮圖會慢慢重做，會用到這個月的張數" onChange={(quality) => set({ quality })} />
            </FormBlock>
          }
        />
      )}
    </SettingPage>
  );
}
/** 用哪一張：照順序，前面有就用前面的。 */
function Order() {
  const { c, sz, sp } = useTheme();
  return (
    <Card gap={8}>
      <Text variant="headline">一支影片用哪一張</Text>
      {["自己傳的圖，或自己選的那一秒", "AI 挑的那一格", "開始播放後第 20 秒的畫面"].map((x, i) => (
        <View key={x} style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
          <View style={{ width: sz(26), height: sz(26), borderRadius: 99, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
            <Text variant="caption" bold tone="accent">
              {i + 1}
            </Text>
          </View>
          <Text variant="callout" style={{ flex: 1 }}>
            {x}
          </Text>
        </View>
      ))}
    </Card>
  );
}
function Stills({ b, onDone }: { b: CoverRulesBoard; onDone: () => unknown }) {
  const { c, sp } = useTheme();
  const [busy, setBusy] = useState("");
  const { all, own, ok, wait } = b.sum;
  const again = async (id?: string) => {
    setBusy(id ?? "all");
    try {
      const { n } = await api<{ n: number }>("POST", `${BASE}/again`, id ? { id } : {});
      flashText(id ? "開始抓了，約一分鐘" : `${n} 支重新排隊，大約 ${Math.max(10, Math.ceil(n / 20) * 10)} 分鐘`, "good");
      void onDone();
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy("");
    }
  };
  return (
    <Card gap={10}>
      <Text variant="headline">{`封面好了 ${ok + own} 支，一共 ${all} 支`}</Text>
      <ProgressBar value={all ? (ok + own) / all : 0} label="好了幾成" />
      <Text variant="callout" tone="muted">
        {[own ? `${own} 支自己傳的` : "", wait ? `${wait} 支排隊中，大約 ${Math.max(10, Math.ceil(wait / 20) * 10)} 分鐘` : "沒有在排隊的"].filter(Boolean).join("・")}
      </Text>
      {b.items.length ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), paddingTop: sp(6) }}>
            <Text bold style={{ flex: 1 }}>{`抓不到畫面的 ${b.items.length} 支`}</Text>
            <Button size="small" variant="secondary" label="全部再試" loading={busy === "all"} onPress={() => void again()} />
          </View>
          {b.items.map((x) => (
            <View key={x.id} style={{ flexDirection: "row", alignItems: "center", borderTopWidth: 1, borderColor: c.border }}>
              <Press squeeze="row" label={`編輯「${x.title}」`} onPress={() => go(`/studio/${x.course}`)} style={{ flex: 1, minWidth: 0, minHeight: 56, justifyContent: "center" }}>
                <Text variant="callout" bold lines={1}>
                  {x.title}
                </Text>
                <Text variant="caption" tone="muted" lines={1}>
                  {[x.type, x.sub, x.has ? "先用舊的那一張" : ""].filter(Boolean).join("・")}
                </Text>
              </Press>
              <IconButton icon="ph-arrow-counter-clockwise-bold" label={`「${x.title}」再試一次`} disabled={!!busy} onPress={() => void again(x.id)} />
            </View>
          ))}
        </>
      ) : (
        <Text variant="callout" tone="success">
          每一支都抓得到。
        </Text>
      )}
    </Card>
  );
}
function Used({ b }: { b: CoverRulesBoard }) {
  const { used, monthly } = b.thumbs;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="callout">{`這個月做了 ${used.toLocaleString("en-US")} 張，上限 ${monthly.toLocaleString("en-US")} 張`}</Text>
      <ProgressBar value={monthly ? Math.min(1, used / monthly) : 0} label="這個月用了幾成" />
    </View>
  );
}
