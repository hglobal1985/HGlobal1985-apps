/** 課程旁邊的東西：活動海報、主辦的中心、怎麼去、名單、活動照片。 */
import { useState } from "react";
import { View } from "react-native";
import type { CoursePage } from "@shared/watch/course.ts";
import { openOutside } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, copyText, fromPic, Img, lazyPart, Section, SheetRow } from "@kit/ui";
import { Shelf } from "@/features/albums/parts.tsx";
import { mapOf } from "@/features/centers/map.ts";

const Viewer = lazyPart(() => import("@/features/albums/viewer.tsx"));

export function Around({ page }: { page: CoursePage }) {
  const { sp } = useTheme();
  const { card, hosts, place } = page;
  const [poster, setPoster] = useState(false);
  const shot = `c-${card.id}-edm`;
  if (!card.edm && !hosts.length && !place && !page.can.roster) return null;
  return (
    <Card bare>
      {card.edm ? (
        <SheetRow title="看活動海報" subtitle="可以放大、下載" onPress={() => setPoster(true)} chevron leading={<View style={{ width: sp(44), height: sp(58), borderRadius: 6, overflow: "hidden" }}><Img {...fromPic(card.edm)} w={95} fill /></View>} />
      ) : null}
      {hosts.map((h) => (
        <SheetRow key={h.name} icon="business-outline" title={h.name} subtitle="主辦" href={h.path ?? undefined} />
      ))}
      {place ? (
        <SheetRow icon="location-outline" title={place.address} subtitle="點一下複製地址" onPress={() => void copyText(place.address, "已複製地址")} action={<Button size="small" variant="secondary" label="導航" onPress={() => openOutside(mapOf(place.mapUrl, place.address))} />} />
      ) : null}
      {page.can.roster ? <SheetRow icon="people-outline" title={card.needsEnroll ? "報名名單" : "訂閱名單"} href={`/course/${card.id}/roster`} /> : null}
      {poster ? <Viewer shots={[{ id: shot, src: card.edm!.src, title: card.title, path: `/album/course/${card.id}/${shot}` }]} onClose={() => setPoster(false)} /> : null}
    </Card>
  );
}
export function Photos({ list }: { list: CoursePage["photos"] }) {
  const { sp } = useTheme();
  if (!list.length) return null;
  return (
    <Section title="活動照片" icon="images-outline" look="plain">
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(12) }}>
        {list.map((x) => (
          <View key={x.path} style={{ width: "47%", flexGrow: 1, maxWidth: 320 }}>
            <Shelf {...x} />
          </View>
        ))}
      </View>
    </Section>
  );
}
