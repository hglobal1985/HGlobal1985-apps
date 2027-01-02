/** 怎麼去：地址（點了複製）、導航、附近停車場和走過去幾分鐘。登入才看得到。 */
import { useState } from "react";
import { View } from "react-native";
import { openOutside } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, copyText, EmptyState, Icon, lazyPart, LoginPrompt, Press, Text } from "@kit/ui";
import type { CenterPage } from "@shared/walk/center.ts";
import { mapOf } from "./map.ts";

const EditPlace = lazyPart(() => import("./edit-place"));

export function PlaceCard({ d, url, inside }: { d: CenterPage; url: string; /** 放在課表卡裡面。 */ inside?: boolean }) {
  const { c, sz, sp } = useTheme();
  const [edit, setEdit] = useState(false);
  const p = d.place;
  // 交通方式那一頁改地址按上面的＋；課表卡裡面的才放這顆。
  const editor = d.edit && inside ? <Button variant="ghost" size="small" icon="create-outline" label={p?.address ? "改地址和停車" : "填地址和停車"} onPress={() => setEdit(true)} /> : null;
  const sheet = edit ? <EditPlace d={d} url={url} onClose={() => setEdit(false)} /> : null;
  if (!p) return inside ? null : <LoginPrompt compact title="登入後看交通方式" body="地址、停車場和走路幾分鐘。" />;
  if (!p.address && !p.parking.length)
    return inside && !d.edit ? null : (
      <>
        {inside ? null : <EmptyState compact icon="location-outline" title="還沒有地址" body={d.edit ? "按上面的＋填地址和停車場。" : undefined} />}
        {editor}
        {sheet}
      </>
    );
  const guide = (href: string) => openOutside(href);
  const badge = { width: sz(28), height: sz(28), borderRadius: 999, alignItems: "center", justifyContent: "center" } as const;
  return (
    <View style={{ gap: sp(4) }}>
      <View style={{ borderRadius: 14, borderWidth: 1.5, borderColor: c.accentSoft, overflow: "hidden", backgroundColor: c.surface }}>
        {p.address ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), backgroundColor: c.accentSoft, paddingLeft: sp(8) }}>
            <View style={{ ...badge, backgroundColor: c.accent }}>
              <Icon name="location" size={16} color={c.textOnAccent} />
            </View>
            <Press squeeze="none" label={`複製地址：${p.address}`} onPress={() => void copyText(p.address, "已複製地址")} style={{ flex: 1, minWidth: 0, minHeight: sz(48), justifyContent: "center", paddingVertical: sp(6) }}>
              <Text>{p.address}</Text>
            </Press>
            <Press label="導航到中心" onPress={() => guide(mapOf(p.mapUrl, p.address))} style={{ minHeight: sz(48), justifyContent: "center" }}>
              <GuideMark />
            </Press>
          </View>
        ) : null}
        {p.parking.map((x, i) => {
          const body = (
            <>
              <View style={{ ...badge, borderWidth: 1.5, borderColor: x.url ? c.accent : c.border }}>
                <Text bold style={{ color: x.url ? c.accentText : c.textMuted }}>
                  P
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, paddingVertical: sp(6) }}>
                <Text tone={x.url ? undefined : "muted"}>{x.name || "停車場"}</Text>
                {x.min ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4) }}>
                    <Icon name="walk" size={14} color={c.accent} />
                    <Text variant="caption" bold tone="accent">
                      走路約 {x.min}{"\u00A0"}分鐘
                    </Text>
                  </View>
                ) : null}
              </View>
            </>
          );
          const row = { flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(48), paddingLeft: sp(8), borderTopWidth: i || p.address ? 1 : 0, borderColor: c.border } as const;
          return x.url ? (
            <Press key={`${x.name}-${i}`} squeeze="none" label={`導航到${x.name}`} onPress={() => guide(x.url)} style={row}>
              {body}
              <GuideMark />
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
/** 導航：一顆圓的圖示鈕。寫字會佔掉三分之一的寬度，地址和停車場的字就被擠成一行三四個字（杜杜龍 2026-12-30）。 */
function GuideMark() {
  const { c, sz } = useTheme();
  return (
    <View style={{ width: sz(38), height: sz(38), marginHorizontal: 8, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.accent }}>
      <Icon name="navigate" size={19} color={c.textOnAccent} />
    </View>
  );
}
