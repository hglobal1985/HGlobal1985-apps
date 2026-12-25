/** 怎麼去：地址（點了複製）、導航、附近停車場和走過去幾分鐘。登入才看得到。 */
import { useState } from "react";
import { View } from "react-native";
import { openOutside } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, copyText, EmptyState, Icon, lazyPart, LoginPrompt, Press, Text } from "@kit/ui";
import type { CenterPage } from "@shared/walk/center.ts";

const EditPlace = lazyPart(() => import("./edit-place"));
const mapOf = (url: string, address: string): string => url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.replace(/[（(][^）)]*[）)]/g, ""))}`;

export function PlaceCard({ d, url, inside }: { d: CenterPage; url: string; /** 放在課表卡裡面。 */ inside?: boolean }) {
  const { c, sz, sp } = useTheme();
  const [edit, setEdit] = useState(false);
  const p = d.place;
  const editor = d.edit ? <Button variant="ghost" size="small" icon="create-outline" label={p?.address ? "改地址和停車" : "填地址和停車"} onPress={() => setEdit(true)} /> : null;
  const sheet = edit ? <EditPlace d={d} url={url} onClose={() => setEdit(false)} /> : null;
  if (!p) return inside ? null : <LoginPrompt compact title="登入後看交通方式" body="地址、停車場和走路幾分鐘。" />;
  if (!p.address && !p.parking.length)
    return inside && !d.edit ? null : (
      <>
        {inside ? null : <EmptyState compact icon="location-outline" title="還沒有地址" />}
        {editor}
        {sheet}
      </>
    );
  const guide = (href: string) => openOutside(href);
  const badge = { width: sz(34), height: sz(34), borderRadius: 999, alignItems: "center", justifyContent: "center" } as const;
  return (
    <View style={{ gap: sp(4) }}>
      <View style={{ borderRadius: 14, borderWidth: 1.5, borderColor: c.accentSoft, overflow: "hidden", backgroundColor: c.surface }}>
        {p.address ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), backgroundColor: c.accentSoft, paddingLeft: sp(12) }}>
            <View style={{ ...badge, backgroundColor: c.accent }}>
              <Icon name="location" size={18} color={c.textOnAccent} />
            </View>
            <Press squeeze="none" label={`複製地址：${p.address}`} onPress={() => void copyText(p.address, "已複製地址")} style={{ flex: 1, minHeight: sz(56), justifyContent: "center", paddingVertical: sp(8) }}>
              <Text>{p.address}</Text>
            </Press>
            <Guide onPress={() => guide(mapOf(p.mapUrl, p.address))} />
          </View>
        ) : null}
        {p.parking.map((x, i) => {
          const body = (
            <>
              <View style={{ ...badge, borderWidth: 1.5, borderColor: x.url ? c.accent : c.border }}>
                <Text bold style={{ color: x.url ? c.accent : c.textMuted }}>
                  P
                </Text>
              </View>
              <View style={{ flex: 1, paddingVertical: sp(8) }}>
                <Text tone={x.url ? undefined : "muted"}>{x.name || "停車場"}</Text>
                {x.min ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4) }}>
                    <Icon name="walk" size={14} color={c.accent} />
                    <Text variant="caption" bold tone="accent">
                      走路約 {x.min} 分鐘到中心
                    </Text>
                  </View>
                ) : null}
              </View>
            </>
          );
          const row = { flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(56), paddingLeft: sp(12), borderTopWidth: i || p.address ? 1 : 0, borderColor: c.border } as const;
          return x.url ? (
            <Press key={`${x.name}-${i}`} squeeze="none" label={`導航到${x.name}`} onPress={() => guide(x.url)} style={row}>
              {body}
              <GuideText />
            </Press>
          ) : (
            <View key={`${x.name}-${i}`} style={{ ...row, paddingRight: sp(12) }}>
              {body}
            </View>
          );
        })}
      </View>
      {editor ? <View style={{ alignItems: "center" }}>{editor}</View> : null}
      {sheet}
    </View>
  );
}
const GuideText = () => (
  <Text bold tone="accent" style={{ paddingHorizontal: 12 }}>
    導航 ›
  </Text>
);
function Guide({ onPress }: { onPress: () => void }) {
  const { sz } = useTheme();
  return (
    <Press label="導航到中心" onPress={onPress} style={{ minHeight: sz(56), justifyContent: "center" }}>
      <GuideText />
    </Press>
  );
}
