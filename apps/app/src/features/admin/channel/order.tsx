/** 排起來長怎樣：用自己的身分和喜好排前十二個，改一個數字就重排一次；箭頭是和現在比往前還是往後。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { EmptyState, FormBlock, Icon, Img, SkeletonRows, Text, type IconName } from "@kit/ui";
import type { ChannelCard, ChannelTune } from "@shared/locker.ts";
import { agoText } from "@shared/time.ts";
import { moves } from "./say.ts";

const KIND: Record<string, IconName> = { video: "videocam-outline", youtube: "logo-youtube", ganjing: "videocam-outline", vimeo: "videocam-outline", image: "image-outline", audio: "musical-notes-outline", link: "link" };
export function Order({ v, live }: { v: ChannelTune; live: ChannelTune }) {
  const { sp } = useTheme();
  const [now, setNow] = useState<string[] | null>(null);
  const [next, setNext] = useState<ChannelCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mine, base] = [JSON.stringify(v), JSON.stringify(live)];
  // 停手半秒才去排，不用拉一下問一次；慢回來的舊答案不要蓋掉新的。
  useEffect(() => {
    let on = true;
    const t = setTimeout(async () => {
      try {
        const ask = (x: string) => api<{ items: ChannelCard[] }>("POST", "/admin/channel/look", JSON.parse(x) as object);
        const [a, b] = await Promise.all([ask(mine), mine === base ? null : ask(base)]);
        if (!on) return;
        setNext(a.items);
        setNow((b ?? a).items.map((x) => x.id));
        setError(null);
      } catch (e) {
        if (on) setError(errorText(e));
      }
    }, 500);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [mine, base]);
  const go = next && now ? moves(now, next.map((x) => x.id)) : [];
  return (
    <FormBlock title="排起來長這樣" hint="用你自己的身分和喜好排的前十二個；還沒發布以前，會員看到的還是原本的。">
      {error ? (
        <Text variant="callout" tone="danger">
          {error}
        </Text>
      ) : null}
      {!next ? (
        error ? null : <SkeletonRows />
      ) : !next.length ? (
        <EmptyState compact icon="cloud-outline" title="還沒有公開的檔案可以排" />
      ) : (
        <View style={{ gap: sp(2) }}>
          {next.map((x, i) => (
            <Row key={x.id} x={x} n={i + 1} go={go[i] ?? 0} fresh={go[i] === null} />
          ))}
        </View>
      )}
    </FormBlock>
  );
}
function Row({ x, n, go, fresh }: { x: ChannelCard; n: number; go: number; fresh: boolean }) {
  const { c, sp, sz } = useTheme();
  const up = fresh || go > 0;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(5) }}>
      <Text variant="callout" bold tone="muted" style={{ width: sz(24), textAlign: "center" }}>
        {n}
      </Text>
      <View style={{ width: sz(56), height: sz(42), borderRadius: 8, overflow: "hidden", backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
        {x.image ? <Img src={x.image} alt="" style={{ width: "100%", height: "100%" }} /> : <Icon name={KIND[x.kind] ?? "document-text-outline"} size={20} color={c.textMuted} />}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="callout" bold lines={1}>
          {x.name}
        </Text>
        <Text variant="caption" tone="muted" lines={1}>
          {`${x.who.name}・${agoText(x.at)}・${x.views + x.likes} 熱度`}
        </Text>
      </View>
      {go || fresh ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <Icon name={up ? "arrow-up" : "arrow-down"} size={16} color={up ? c.success : c.textMuted} />
          <Text variant="caption" bold tone={up ? "success" : "muted"}>
            {fresh ? "新的" : Math.abs(go)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
