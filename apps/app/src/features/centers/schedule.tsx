/** 每月課表：一進來就是最新上傳的那個月（不管現在幾月，杜杜龍 2026-12-30），左右滑或按箭頭換月；點一下放大。
 * 整張課表和換月份的箭頭一定在第一個畫面裡，不用捲（杜杜龍 2026-12-30）；下面是地址、停車。「快要開始的活動」拿掉了，不要加回來（X-039）。 */
import { useEffect, useRef, useState } from "react";
import { type HostInstance, View } from "react-native";
import { useRoom, useTheme } from "@kit/theme";
import { Card, EmptyState, fromPic, IconButton, Img, lazyPart, Press, Text, today, useRoomBelow, useSwipe } from "@kit/ui";
import { fitLine } from "@kit/ui/fit-line.ts";
import { monthText, type CenterPage } from "@shared/walk/center.ts";
import { did } from "../achieve/did.ts";
import { PhotoViewer } from "../albums/wall.tsx";
import { albumPath } from "./posters.tsx";
import { PlaceCard } from "./place.tsx";

const Years = lazyPart(() => import("./years"));
const EditMonth = lazyPart(() => import("./edit-month"));

export function Schedule({ d, url, tight, adding = false, onAdded = () => undefined }: { d: CenterPage; url: string; /** 放在找課打開的那一格裡：不要外框，換月份的那一排矮一點，照片、整張課表和箭頭才放得進同一個畫面。 */ tight?: boolean; /** 按了上面的＋（找課裡只看，沒有這顆）。 */ adding?: boolean; onAdded?: () => void }) {
  const { fs, sp, sz } = useTheme();
  const pic = useRef<HostInstance>(null);
  const below = useRoomBelow(pic);
  const wide = useRoom("wide") >= 860;
  const list = d.schedules; // 新的月份在前
  const now = today().slice(0, 7);
  const [ym, setYm] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  /** 伺服器還沒量過寬高的圖：載好以後照真正的比例。 */
  const [shape, setShape] = useState<Record<string, number>>({});
  const [bar, setBar] = useState(0);
  const [sheet, setSheet] = useState<"years" | null>(null);
  const picked = list.findIndex((x) => x.ym === ym);
  const at = Math.max(0, picked);
  const shown = list[at];
  // 右邊有東西放才分左右兩欄：還沒有課表、還沒填地址時分兩欄，左邊那塊看起來會歪掉。
  const two = wide && !!shown && (list.length > 1 || !!d.place?.address || !!d.place?.parking.length);
  const month = shown ? `${Number(shown.ym.slice(5))} 月課表` : "";
  const year = shown ? `${shown.ym.slice(0, 4)} 年${shown.ym === now ? "・本月" : ""}` : "";
  // 年份的字是月份的七成大：換算成一樣大的字，一起量放不放得下。
  const big = fitLine(month + year, bar ? (bar - sp(6)) * 1.12 : 0, fs(18), fs(12));
  const move = (by: number) => {
    const next = list[at + by];
    if (next) setYm(next.ym);
  };
  // 往左滑看比較舊的，和按右邊的箭頭一樣。
  const swipe = useSwipe((by) => move(by));
  const ratio = shown ? (shown.pic.ratio ?? shape[shown.ym] ?? 1.41) : 1.41;
  // 圖最高到哪裡：看得到的高度扣掉下面換月份那一排。非常矮的畫面也至少留這麼高，再小就看不出是課表了。
  const tall = below === null ? null : Math.max(180, below - sz(44) - sp(tight ? 6 : 10) - sp(tight ? 6 : 18));
  const seen = !!shown;
  useEffect(() => {
    if (seen) did("schedule");
  }, [seen]);
  // 夠寬的時候，課表在左、交通和停車在右，不用捲很久。
  const body = (
    <View style={two ? { flexDirection: "row", gap: sp(20), alignItems: "flex-start" } : { gap: sp(10) }}>
      <View style={two ? { flex: 2, gap: sp(tight ? 6 : 10) } : { gap: sp(tight ? 6 : 10) }}>
        {shown ? (
          <>
            <View ref={pic} {...swipe} style={tall ? { width: "100%", maxWidth: Math.round(tall * ratio), alignSelf: "center" } : undefined}>
              <Press squeeze="none" label={`${monthText(shown.ym)}課表，點一下放大`} onPress={() => setZoom(true)}>
                <Img key={shown.pic.src} {...fromPic(shown.pic)} w={760} ratio={ratio} radius={10} fit="contain" eager onRatio={(r) => shown.pic.ratio || setShape((s) => ({ ...s, [shown.ym]: r }))} />
              </Press>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
              <Arrow icon="chevron-back" label="比較新的月份" off={at === 0} onPress={() => move(-1)} />
              {/* 一定一行：放不下就把字縮小，不可以把「課表」擠到下一行（杜杜龍 2026-12-30）。 */}
              <Press label={`${monthText(shown.ym)}課表，回到最新的`} onPress={() => setYm(null)} onLayout={(e) => setBar(e.nativeEvent.layout.width)} style={{ flex: 1, minWidth: 0, minHeight: sz(44), alignItems: "center", justifyContent: "center" }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", gap: sp(6) }}>
                  <Text variant="headline" fixed lines={1} style={{ fontSize: big, lineHeight: big * 1.4 }}>
                    {month}
                  </Text>
                  <Text variant="caption" tone="muted" fixed lines={1} style={{ fontSize: big * 0.72, lineHeight: big * 1.4 }}>
                    {year}
                  </Text>
                </View>
              </Press>
              <Arrow icon="chevron-forward" label="比較舊的月份" off={at === list.length - 1} onPress={() => move(1)} />
            </View>
          </>
        ) : (
          <EmptyState compact icon="calendar-outline" title="還沒有課表" body={d.edit ? "按上面的＋上傳這個月的課表。" : "中心上傳以後會出現在這裡，也會通知訂閱的人。"} />
        )}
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
  );
  return (
    <>
      {tight ? body : <Card gap={10}>{body}</Card>}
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
      {adding ? <EditMonth id={d.id} list={list} url={url} start={ym ?? nextMonth(list, now)} onDone={setYm} onClose={onAdded} /> : null}
    </>
  );
}
/** 按＋上傳時先選好哪一個月：從本月往後，第一個還沒有課表的；都有了就是最新的那個月（多半是要換圖）。 */
function nextMonth(list: CenterPage["schedules"], now: string): string {
  const next = [0, 1, 2].map((n) => new Date(Date.UTC(Number(now.slice(0, 4)), Number(now.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7));
  return next.find((m) => !list.some((x) => x.ym === m)) ?? list[0]!.ym;
}
function Arrow({ icon, label, off, onPress }: { icon: "chevron-back" | "chevron-forward"; label: string; off: boolean; onPress: () => void }) {
  const { c, sz } = useTheme();
  return (
    <View style={{ opacity: off ? 0.35 : 1, borderRadius: 999, backgroundColor: c.accentSoft, width: sz(36), height: sz(36), alignItems: "center", justifyContent: "center" }}>
      <IconButton icon={icon} label={label} size={20} color={c.accent} onPress={off ? () => undefined : onPress} />
    </View>
  );
}
