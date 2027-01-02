/**
 * 聽和調整：聽切點前後十二秒，點一句就從那一句開始（或到那一句結束），要很準就放大來對。
 * 灰的是會切掉的；正在唸哪一句會亮起來。按「發布」馬上生效，五秒內可以復原。
 */
import { Fragment, useRef, useState } from "react";
import { ScrollView, type ScrollViewInstance, View } from "react-native";
import { useApi } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { Button, Chips, EditSheet, ErrorView, Press, SegmentTabs, SkeletonRows, Text } from "@kit/ui";
import type { SpeechLine } from "@shared/speech.ts";
import { clock } from "@shared/time.ts";
import { TRIM_WHY, type TrimRow, type TrimSay, type TrimSide, trimSays, type TrimWhy } from "@shared/trims.ts";
import { Peek, type PeekHandle } from "@/features/studio/peek";
import { RangeZoom } from "@/features/studio/range-zoom.tsx";
import { type Cut, cutAtSay, cutOf, cutText, lineAt, moreWin, setCut, stays, type Win, winAt, WORD } from "./cut.ts";
import { save, TRIMS } from "./part.ts";

/** 切點前面、後面各聽幾秒。 */
const TRY = 12;
/** 捲到切點時，上面留多高看得到前面幾句。 */
const ABOVE = 90;
/** 影片最多佔畫面多高。 */
const SHARE = 0.24;
const WHY = (Object.keys(TRIM_WHY) as TrimWhy[]).map((key) => ({ key, label: TRIM_WHY[key] }));
/** 打開先看哪裡：現在的切點；沒有切的看 AI 猜的地方；都沒有就看最前面、最後面。 */
const spot = (r: TrimRow, side: TrimSide): number => cutOf(side, r, r.long) ?? r[side].at ?? (side === "start" ? 0 : r.long);

export default function AdjustSheet({ r, pad, onClose }: { r: TrimRow; pad: number; onClose: () => void }) {
  const { sp, big } = useTheme();
  const { height } = useLayout();
  const box = useRef<PeekHandle>(null);
  /** 正在試聽：播到第幾秒停。 */
  const stop = useRef<number | null>(null);
  const list = useRef<ScrollViewInstance>(null);
  /** 這一邊的字有沒有捲到切點過：只捲一次，之後他自己滑到哪裡就停在哪裡。 */
  const shown = useRef<TrimSide | null>(null);
  const [side, setSide] = useState<TrimSide>("start");
  const [cut, setAll] = useState<Cut>({ from: r.from, to: r.to });
  const [win, setWin] = useState<Record<TrimSide, Win>>({ start: winAt(spot(r, "start"), r.long), end: winAt(spot(r, "end"), r.long) });
  const [now, setNow] = useState<number | null>(null);
  const [why, setWhy] = useState<TrimWhy | null>(null);
  const [zoom, setZoom] = useState(false);
  const at = cutOf(side, cut, r.long);
  const guess = r[side].found !== "found" ? r[side].at : null;
  const here = at ?? guess ?? (side === "start" ? 0 : r.long);

  const halt = (back: number) => {
    stop.current = null;
    setNow(null);
    box.current?.pause();
    box.current?.seek(back);
  };
  const put = (n: number | null, s = side) => {
    const next = setCut(s, cut, n, r.long);
    setAll(next);
    halt(cutOf(s, next, r.long) ?? (s === "start" ? 0 : r.long));
  };
  const turn = (s: TrimSide) => {
    setSide(s);
    halt(cutOf(s, cut, r.long) ?? spot(r, s));
  };
  const listen = (from = here - TRY, to = here + TRY) => {
    stop.current = Math.min(r.long - 0.5, to);
    setNow(Math.max(0, from));
    box.current?.seek(Math.max(0, from));
    box.current?.play();
  };
  const whole = cut.from <= 0 && cut.to >= r.long;
  /** AI 有把握、他又改了：問一下原因，之後拿來調 AI。 */
  const fixed = (["start", "end"] as const).some((s) => r[s].found === "found" && cutOf(s, cut, r.long) !== r[s].at);
  const dirty = cut.from !== r.from || cut.to !== r.to;
  const top = (
    <View style={{ gap: sp(10) }}>
      <SegmentTabs options={(["start", "end"] as const).map((s) => ({ key: s, label: cutText(s, cutOf(s, cut, r.long)) }))} value={side} onChange={turn} />
      {/* 矮的畫面（小手機、電腦）影片小一點，下面的字才看得到幾句。 */}
      <View style={{ width: "100%", maxWidth: Math.round(height * SHARE * (16 / 9)), alignSelf: "center" }}>
        <Peek ref={box} still media={r.media} at={spot(r, "start")} onTime={(n) => stop.current !== null && (n >= stop.current ? halt(here) : setNow(n))} />
      </View>
      <View style={{ flexDirection: big ? "column" : "row", gap: sp(8) }}>
        <View style={big ? undefined : { flex: 1.3 }}>
          <Button fullWidth size="small" icon={now === null ? "ph-play-fill" : "ph-stop-fill"} label={now === null ? "聽切點" : "停"} onPress={() => (now === null ? listen() : halt(here))} />
        </View>
        <View style={big ? undefined : { flex: 1 }}>
          <Button fullWidth size="small" variant="secondary" label="放大對準" onPress={() => (halt(here), setZoom(true))} />
        </View>
        <View style={big ? undefined : { flex: 1 }}>
          <Button fullWidth size="small" variant="secondary" label={`${WORD[side]}不切`} disabled={at === null} onPress={() => put(null)} />
        </View>
      </View>
      {guess !== null && at !== guess ? <Button size="small" variant="ghost" label={`用 AI 猜的 ${clock(guess)}`} onPress={() => put(guess)} /> : null}
      {fixed ? <Chips scroll label="為什麼改？可以不選" options={WHY} value={why} onChange={(k) => setWhy(k === why ? null : k)} /> : null}
      <Text variant="callout" tone="muted">
        {side === "start" ? "點一句，就從那一句開始播。灰色的會切掉。" : "點一句，就播到那一句結束。灰色的會切掉。"}
      </Text>
    </View>
  );
  const says = <Says key={side} r={r} side={side} at={at} here={here} line={at !== null ? cutText(side, at) : guess !== null ? `AI 猜：${cutText(side, guess)}` : null} win={win[side]} now={now} onWin={(w) => setWin({ ...win, [side]: w })} onPick={(s) => put(cutAtSay(side, s, pad))} onCut={(y) => shown.current !== side && ((shown.current = side), list.current?.scrollTo({ y: Math.max(0, y - ABOVE), animated: false }))} />;
  return (
    <EditSheet title="聽和調整" subtitle={r.title} tall scroll={big} always dirty={dirty} saveLabel={whole ? "整支都不切" : "發布"} onSave={() => save(r, cut, fixed ? why : null)} onClose={onClose}>
      {big ? (
        <>
          {top}
          {says}
        </>
      ) : (
        <View style={{ flex: 1, minHeight: 0, gap: sp(8) }}>
          {top}
          <ScrollView ref={list} style={{ flex: 1, minHeight: 0 }} contentContainerStyle={{ paddingBottom: sp(8) }}>
            {says}
          </ScrollView>
        </View>
      )}
      {zoom ? <RangeZoom media={r.media} from={cut.from} to={cut.to} long={r.long} first={side === "start" ? "from" : "to"} onPick={(from, to) => setAll({ from: from > 0 ? from : 0, to: to >= r.long ? r.long : to })} onClose={() => setZoom(false)} /> : null}
    </EditSheet>
  );
}

/** here＝那條線畫在第幾秒（切點；沒切就是 AI 猜的、或最前面、最後面），line＝線上面寫什麼，null＝不畫線、只捲過去。 */
function Says({ r, side, at, here, line, win, now, onWin, onPick, onCut }: { r: TrimRow; side: TrimSide; at: number | null; here: number; line: string | null; win: Win; now: number | null; onWin: (w: Win) => void; onPick: (s: TrimSay) => void; onCut: (y: number) => void }) {
  const { c, sp } = useTheme();
  const { data, fail, busy, reload } = useApi<{ lines: SpeechLine[] }>(`${TRIMS}/${r.id}/lines?from=${win[0]}&to=${win[1]}`, { keep: true });
  if (fail && !data) return <ErrorView fail={fail} onRetry={reload} />;
  if (!data) return <SkeletonRows />;
  const says = trimSays(data.lines);
  const more = (way: "before" | "after") => <Button size="small" variant="ghost" loading={busy} label={way === "before" ? `再往前看（現在從 ${clock(win[0])}）` : `再往後看（現在到 ${clock(win[1])}）`} onPress={() => onWin(moreWin(win, way, r.long))} />;
  const cutRow = lineAt(side, says, here);
  const mark = (
    <View onLayout={(e) => onCut(e.nativeEvent.layout.y)}>
      {line ? (
        <Text variant="callout" bold tone="accent" style={{ borderTopWidth: 2, borderTopColor: c.accent, paddingTop: sp(4), marginTop: sp(4) }}>
          {line}
        </Text>
      ) : null}
    </View>
  );
  return (
    <View>
      {win[0] > 0 ? more("before") : null}
      {says.length ? null : (
        <Text tone="muted" center>
          這幾分鐘沒有人講話
        </Text>
      )}
      {says.map((s, i) => {
        const on = stays(side, s, at);
        const read = now !== null && now >= s.from && now < Math.max(s.to, says[i + 1]?.from ?? s.to);
        return (
          <Fragment key={`${s.from}`}>
            {i === cutRow ? mark : null}
            <Press squeeze="row" label={`${clock(s.from)} ${s.text}，${side === "start" ? "從這裡開始" : "到這裡結束"}`} onPress={() => onPick(s)} style={{ flexDirection: "row", gap: sp(10), paddingVertical: sp(7), paddingHorizontal: sp(6), borderRadius: 10, backgroundColor: read ? c.accentSoft : undefined, opacity: on ? 1 : 0.55 }}>
              <Text variant="callout" tone="muted" style={{ minWidth: sp(54), fontVariant: ["tabular-nums"] }}>
                {clock(s.from)}
              </Text>
              <Text style={{ flex: 1 }}>{s.text}</Text>
            </Press>
          </Fragment>
        );
      })}
      {cutRow === says.length ? mark : null}
      {win[1] < r.long ? more("after") : null}
    </View>
  );
}
