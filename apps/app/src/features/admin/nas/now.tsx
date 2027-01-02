/** NAS 現在的狀況：連不連得到、上次同步、硬碟、今天播幾次，和最近 30 天斷過幾次。 */
import { useState } from "react";
import { View } from "react-native";
import { api } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, flashFail, flashText, Fold, ProgressBar, Text } from "@kit/ui";
import { freeOf, lastedMin, minutesText, NAS_VER, type NasPage, type NasRules, outageText } from "@shared/nas.ts";
import { sizeText } from "@shared/text.ts";
import { agoText, whenText } from "@shared/time.ts";
import { Lamp } from "../parts/lamp.tsx";

export function Now({ p, rules, again }: { p: NasPage; /** 已經發布的設定。 */ rules: NasRules; again: () => void }) {
  const { sp } = useTheme();
  const [busy, setBusy] = useState(false);
  const sync = async () => {
    setBusy(true);
    try {
      await api("POST", "/admin/nas/sync", {});
      flashText("開始同步了，大約一分鐘後看得到");
      setTimeout(again, 20_000);
    } catch (e) {
      flashFail(e);
    } finally {
      setBusy(false);
    }
  };
  const now = p.pulse;
  const old = !!now && now.ver < NAS_VER;
  const why = !p.on ? "網站接上 NAS 以後才能用" : p.state !== "ok" ? "連得到 NAS 才能用" : old ? "NAS 上的小程式要先換成新版" : undefined;
  return (
    <Card gap={14}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
        <Lamp state={p.state} size={32} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="title">{p.on ? `NAS ${p.text}` : p.text}</Text>
          <Text variant="callout" tone="muted">
            {now ? `${agoText(now.at)}同步過，每 ${rules.every} 分鐘一次` : "還沒有同步過"}
          </Text>
        </View>
      </View>
      {old ? <Text variant="callout" tone="danger">NAS 上的小程式是舊版，請告訴 AI「更新 NAS 小程式」。</Text> : null}
      {now && !old ? <Numbers p={p} now={now} rules={rules} /> : null}
      <Outages p={p} />
      <Button size="small" variant="secondary" icon="ph-arrows-clockwise-bold" label="馬上同步" loading={busy} why={why} onPress={() => void sync()} />
    </Card>
  );
}
function Numbers({ p, now, rules }: { p: NasPage; now: NonNullable<NasPage["pulse"]>; rules: NasRules }) {
  const { c, sp, tint } = useTheme();
  const free = freeOf(now);
  const low = free !== null && free < rules.freePct;
  const wait = Math.max(0, now.films - p.live);
  const lines: [string, string][] = [
    ["影片", `${now.films.toLocaleString("en-US")} 支（${sizeText(now.bytes) || "0 KB"}）`],
    ["登記到行動大學", `${p.live.toLocaleString("en-US")} 支${wait ? `，還有 ${wait.toLocaleString("en-US")} 支` : ""}`],
    ["今天播了", `${now.plays.toLocaleString("en-US")} 次${now.out ? `，送出 ${sizeText(now.out)}` : ""}`],
    ["今天同時最多送", `${now.peak} 條`],
    ["「垃圾桶」資料夾", now.bin ? `${now.bin} 支，可以自己清掉` : "沒有東西"],
    ...(p.edits ? [["等著寫回 NAS 的修改", `${p.edits} 支`] as [string, string]] : []),
  ];
  return (
    <View style={{ gap: sp(8) }}>
      {free === null ? null : (
        <View style={{ gap: sp(4) }}>
          <Text bold tone={low ? "danger" : undefined}>{`硬碟還有 ${sizeText(now.free)}（${free}%）`}</Text>
          <ProgressBar value={(100 - free) / 100} color={low ? c.danger : tint("main")} label={`硬碟用了 ${100 - free}%`} />
        </View>
      )}
      {lines.map(([k, v]) => (
        <View key={k} style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: sp(12) }}>
          <Text tone="muted">{k}</Text>
          <Text bold>{v}</Text>
        </View>
      ))}
    </View>
  );
}
function Outages({ p }: { p: NasPage }) {
  const { sp } = useTheme();
  if (!p.outages.length) return p.on ? <Text variant="callout" tone="muted">最近 30 天沒有斷過。</Text> : null;
  return (
    <Fold title={`最近 30 天${outageText(p.outages, Date.now())}`}>
      <View style={{ gap: sp(6) }}>
        {p.outages.map((x) => (
          <Text key={x.since} variant="callout">{`${whenText(x.since)} 開始，${x.until ? minutesText(lastedMin(x, Date.now())) : "現在還沒恢復"}`}</Text>
        ))}
      </View>
    </Fold>
  );
}
