/** 每月課表：預設本月，左右滑或按箭頭換月；點一下放大。下面是交通、停車，再下面是快要開始的活動。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useRoom, useTheme } from "@kit/theme";
import { CardRow, CourseTile } from "@kit/content";
import { Button, Card, EmptyState, fromPic, IconButton, Img, lazyPart, Press, Section, Text, today, useSwipe } from "@kit/ui";
import { monthText, type CenterPage } from "@shared/walk/center.ts";
import { did } from "../achieve/did.ts";
import { PhotoViewer } from "../albums/wall.tsx";
import { albumPath } from "./posters.tsx";
import { PlaceCard } from "./place.tsx";

const Years = lazyPart(() => import("./years"));
const EditMonth = lazyPart(() => import("./edit-month"));

export function Schedule({ d, url }: { d: CenterPage; url: string }) {
  const { sp } = useTheme();
  const wide = useRoom("wide") >= 860;
  const list = d.schedules; // 新的月份在前
  const now = today().slice(0, 7);
  // 本月；本月還沒有就用不晚於本月、最新的一張。
  const first = Math.max(0, list.findIndex((x) => x.ym <= now));
  const [ym, setYm] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  /** 伺服器還沒量過寬高的圖：載好以後照真正的比例。 */
  const [shape, setShape] = useState<Record<string, number>>({});
  const [sheet, setSheet] = useState<"years" | "edit" | null>(null);
  const picked = list.findIndex((x) => x.ym === ym);
  const at = picked >= 0 ? picked : first;
  const shown = list[at];
  // 右邊有東西放才分左右兩欄：還沒有課表、還沒填地址時分兩欄，左邊那塊看起來會歪掉。
  const two = wide && !!shown && (list.length > 1 || !!d.place?.address || !!d.place?.parking.length);
  const move = (by: number) => {
    const next = list[at + by];
    if (next) setYm(next.ym);
  };
  // 往左滑看比較舊的，和按右邊的箭頭一樣。
  const swipe = useSwipe((by) => move(by));
  const seen = !!shown;
  useEffect(() => {
    if (seen) did("schedule");
  }, [seen]);
  return (
    <>
      <Card gap={10}>
        {/* 夠寬的時候，課表在左、交通和停車在右，不用捲很久。 */}
        <View style={two ? { flexDirection: "row", gap: sp(20), alignItems: "flex-start" } : { gap: sp(10) }}>
          <View style={two ? { flex: 2, gap: sp(10) } : { gap: sp(10) }}>
            {shown ? (
              <>
                <View {...swipe}>
                  <Press squeeze="none" label={`${monthText(shown.ym)}課表，點一下放大`} onPress={() => setZoom(true)}>
                    <Img key={shown.pic.src} {...fromPic(shown.pic)} w={760} ratio={shown.pic.ratio ?? shape[shown.ym] ?? 1.41} radius={10} fit="contain" eager onRatio={(r) => shown.pic.ratio || setShape((s) => ({ ...s, [shown.ym]: r }))} />
                  </Press>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
                  <Arrow icon="chevron-back" label="比較新的月份" off={at === 0} onPress={() => move(-1)} />
                  <Press label="回到本月" onPress={() => setYm(null)} style={{ flex: 1, alignItems: "center", minHeight: 48, justifyContent: "center" }}>
                    <Text variant="title" center>
                      {Number(shown.ym.slice(5))} 月課表
                    </Text>
                    <Text variant="caption" tone="muted">
                      {shown.ym.slice(0, 4)} 年{shown.ym === now ? "・本月" : ""}
                    </Text>
                  </Press>
                  <Arrow icon="chevron-forward" label="比較舊的月份" off={at === list.length - 1} onPress={() => move(1)} />
                </View>
              </>
            ) : (
              <EmptyState compact icon="calendar-outline" title="還沒有課表" body={d.edit ? "按下面的按鈕上傳這個月的課表。" : "中心上傳以後會出現在這裡，也會通知訂閱的人。"} />
            )}
            {d.edit ? <Button variant="secondary" icon="add" label={shown ? "上傳或換課表" : "上傳課表"} onPress={() => setSheet("edit")} /> : null}
          </View>
          <View style={two ? { flex: 1, gap: sp(10) } : { gap: sp(10) }}>
            <PlaceCard d={d} url={url} inside />
            {list.length > 1 ? (
              <Press onPress={() => setSheet("years")} style={{ alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: sp(12) }}>
                <Text bold tone="accent">
                  看歷年課表 ›
                </Text>
              </Press>
            ) : null}
          </View>
        </View>
      </Card>
      {d.soon.length ? (
        <Section title="快要開始的活動" icon="ph-calendar-dots-fill" tint="red" count={d.soon.length}>
          <CardRow width={168}>
            {d.soon.map((x) => (
              <CourseTile key={x.id} card={x} width={168} ratio={3 / 4} />
            ))}
          </CardRow>
        </Section>
      ) : null}
      {zoom && shown ? (
        <PhotoViewer
          shots={list.map((x) => ({ id: `m-${d.id}-${x.ym}`, src: x.pic.src, title: `${d.name}　${monthText(x.ym)}課表`, w: 760, path: `${albumPath(d, "schedule")}/m-${d.id}-${x.ym}` }))}
          start={at}
          album={albumPath(d, "schedule")}
          onIndex={(i) => setYm(list[i]!.ym)}
          onClose={() => setZoom(false)}
        />
      ) : null}
      {sheet === "years" ? <Years list={list} now={shown?.ym ?? null} onPick={setYm} onClose={() => setSheet(null)} /> : null}
      {sheet === "edit" ? <EditMonth id={d.id} list={list} url={url} start={shown?.ym ?? now} onDone={setYm} onClose={() => setSheet(null)} /> : null}
    </>
  );
}
function Arrow({ icon, label, off, onPress }: { icon: "chevron-back" | "chevron-forward"; label: string; off: boolean; onPress: () => void }) {
  const { c, sz } = useTheme();
  return (
    <View style={{ opacity: off ? 0.35 : 1, borderRadius: 999, backgroundColor: c.accentSoft, width: sz(48), height: sz(48), alignItems: "center", justifyContent: "center" }}>
      <IconButton icon={icon} label={label} color={c.accent} onPress={off ? () => undefined : onPress} />
    </View>
  );
}
