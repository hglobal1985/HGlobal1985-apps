/** 通行證：學生證的樣子——綠色抬頭、頭像、獎銜、中心，下面是行動條碼。 */
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../../theme/theme.tsx";
import { shadow } from "../../theme/tokens.ts";
import { Avatar } from "../../ui/avatar.tsx";
import { Icon } from "../../ui/icon";
import { QrCode, QrPhoto } from "../../ui/qr-code.tsx";
import { RankBadge } from "../../ui/rank-badge.tsx";
import { Text } from "../../ui/text.tsx";
import type { PassProps } from "../types.ts";

export default function Pass(p: PassProps) {
  return <PassView {...p} />;
}
/** 別款佈景的裝飾：head 抬頭後面的畫、line 抬頭下面那一條。 */
/** 條碼最小縮到這裡：再小就不好掃了。 */
const QR_MIN = 150;
export function PassView({ head, line, name, avatar, rankName, badge, center, system, kindLabel, code, photo, ask, no, since, stats, secondsLeft, actions, room }: PassProps & { head?: ReactNode; line?: ReactNode }) {
  const { c, sp, sz } = useTheme();
  const most = Math.min(sz(photo ? 240 : 208), 300);
  // 條碼以外的東西多高：量整張卡再減掉條碼，字放多大都算得準。
  const [rest, setRest] = useState(0);
  const qr = room && rest ? Math.max(QR_MIN, Math.min(most, Math.floor(room - rest))) : most;
  return (
    <View onLayout={(e) => setRest(Math.ceil(e.nativeEvent.layout.height) - qr)} style={{ borderRadius: 22, overflow: "hidden", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, boxShadow: shadow.card }}>
      <View style={{ backgroundColor: c.navBar, paddingHorizontal: sp(16), paddingVertical: sp(8), flexDirection: "row", alignItems: "center", gap: sp(10), overflow: "hidden" }}>
        {head}
        <Icon name="hg-seedling" size={22} color={c.navPill} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="headline" style={{ color: c.navText }}>
            寰宇行動大學
          </Text>
        </View>
        <Text variant="caption" style={{ color: c.navText }}>
          {kindLabel}
        </Text>
      </View>
      {line ?? <View style={{ height: 4, backgroundColor: c.navPill }} />}
      <View style={{ paddingHorizontal: sp(16), paddingVertical: sp(12), gap: sp(10) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(14) }}>
          <Avatar name={name} src={avatar} size={64} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="display" lines={2}>
              {name}
            </Text>
            <Text bold tone="accent">
              {rankName ?? ""}
            </Text>
            <Text variant="callout" tone="muted">
              {[system, center].filter(Boolean).join("・")}
            </Text>
          </View>
          <RankBadge badge={badge} width={sz(48)} label={rankName ?? undefined} />
        </View>
        <View style={{ alignItems: ask ? "stretch" : "center", gap: sp(6) }}>
          {photo ? <QrPhoto src={photo} size={qr} /> : code ? <QrCode text={code} size={qr} /> : ask ? ask : <View style={{ width: qr, height: qr, borderRadius: 14, backgroundColor: c.surfaceMuted }} />}
          {(no || since) && !ask ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", columnGap: sp(10) }}>
              {no ? (
                <Text bold style={{ letterSpacing: 1 }}>
                  {no}
                </Text>
              ) : null}
              {since ? (
                <Text variant="caption" tone="muted">
                  {since.replaceAll("-", "/")} 加入
                </Text>
              ) : null}
            </View>
          ) : null}
          {secondsLeft !== undefined ? (
            <Text variant="caption" tone="muted">
              {secondsLeft} 秒後換新的條碼
            </Text>
          ) : null}
        </View>
        {stats.length ? (
          <View style={{ flexDirection: "row", borderTopWidth: 1, borderTopColor: c.border, paddingTop: sp(12) }}>
            {stats.map((s) => (
              <View key={s.label} style={{ flex: 1, alignItems: "center" }}>
                <Text variant="title">{s.value}</Text>
                <Text variant="caption" tone="muted">
                  {s.label}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {actions}
      </View>
    </View>
  );
}
