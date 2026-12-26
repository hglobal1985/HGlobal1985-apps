/** 正在放短片：選好影片就自動隨機截 50 秒、剪好、上傳、放進大卡，這裡看得到做到哪；放好的可以試播、換一段、自己挑一段。 */
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { warnUnload } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, confirmAsk, Icon, Img, type Picked, Press, ProgressBar, Text, useKeepAwake } from "@kit/ui";
import { OPENER_MAX, type OpenerCard, type OpenerClip, openerEnd, openerRoom, openerWhole } from "@shared/openers.ts";
import { clock } from "@shared/time.ts";
import { PlaySheet, reloadOpeners } from "./card-sheet.tsx";
import { TOOLS } from "./cut-tools.ts";
import { type Cut, Cuts } from "./cuts.ts";
import { PickSheet } from "./pick-sheet.tsx";

export function CutSheet({ card, swap, files, onClose }: { card: OpenerCard; swap?: OpenerClip; files: readonly Picked[]; onClose: () => void }) {
  const { sp } = useTheme();
  // 還有幾格只看打開那一刻：放進去以後大卡的數字會跟著變。
  const [room] = useState(() => (swap ? 1 : openerRoom(card)));
  const cuts = useMemo(() => new Cuts({ kind: card.kind, id: card.id, room, swap: swap?.id }, TOOLS), [card.kind, card.id, room, swap?.id]);
  useEffect(() => {
    void cuts.add(files);
    return () => cuts.close();
  }, [cuts, files]);
  const list = cuts.items.use();
  const over = cuts.over.use();
  const busy = cuts.busy.use();
  const [play, setPlay] = useState<OpenerClip | null>(null);
  const [pick, setPick] = useState<Cut | null>(null);
  useKeepAwake(busy);
  useEffect(() => {
    if (!busy) return;
    warnUnload(true);
    return () => warnUnload(false);
  }, [busy]);
  // 每放好一段就重抓：短影音馬上播得到，下面才有得試播。
  const made = list.flatMap((x) => (x.state === "done" ? [x.id] : [])).join();
  useEffect(() => {
    if (made) reloadOpeners();
  }, [made]);

  const leave = async (): Promise<boolean> => {
    const left = cuts.left();
    if (left && !(await confirmAsk("還沒放完", `還有 ${left} 段沒放進去。停下來的話，已經放好的會留著。`, "停下來"))) return false;
    cuts.stop();
    return true;
  };
  const clipOf = (x: Cut) => card.clips.find((k) => k.id === x.id);
  const done = list.filter((x) => x.state === "done").length;
  return (
    <>
      <BottomSheet title={busy ? "正在放短片" : `放好 ${done} 支短片`} subtitle={swap ? `${card.name}・換掉「${swap.title}」` : card.name} tall closeLabel={busy ? "停下來" : "好了"} onClose={onClose} beforeClose={leave}>
        <View style={{ gap: sp(12), paddingBottom: sp(8) }}>
          {over.length ? <Over names={over} room={room} /> : null}
          {busy ? (
            <Text variant="callout" tone="muted">
              自動隨機截 50 秒，都在這台手機或電腦上做。做完之前，畫面請先不要關。
            </Text>
          ) : null}
          {list.map((x) => (
            <Row key={x.key} x={x} clip={clipOf(x)} cuts={cuts} onPlay={setPlay} onPick={() => setPick(x)} />
          ))}
        </View>
      </BottomSheet>
      {play ? <PlaySheet x={play} onClose={() => setPlay(null)} /> : null}
      {pick ? <PickSheet x={pick} other={cuts.other(pick)} from={cuts.file(pick)!} onUse={(at) => void cuts.redo(pick, { at, title: clipOf(pick)?.title })} onClose={() => setPick(null)} /> : null}
    </>
  );
}
/** 放不下的先講清楚是哪幾支。 */
function Over({ names, room }: { names: readonly string[]; room: number }) {
  const { c, sp } = useTheme();
  return (
    <View role="alert" style={{ flexDirection: "row", gap: sp(10), backgroundColor: c.warningSoft, borderRadius: 14, padding: sp(12) }}>
      <Icon name="ph-warning-circle-fill" size={22} color={c.warning} />
      <View style={{ flex: 1, gap: sp(3) }}>
        <Text bold>
          這 {names.length} 支放不下，沒有放
        </Text>
        <Text variant="callout">
          {names.slice(0, 8).join("、")}
          {names.length > 8 ? "…" : ""}
        </Text>
        <Text variant="callout" tone="muted">
          一張大卡最多 {OPENER_MAX} 支，這一張原本還有 {room} 格；一支影片會截兩段，佔兩格。
        </Text>
      </View>
    </View>
  );
}
const SAY = { wait: "排隊中", open: "正在讀影片", cut: "正在剪", send: "正在上傳", done: "放好了", bad: "沒有放成" } as const;
/** 「第 1 段 0:42～1:32」「1:12～2:02」「整支 48 秒」。 */
export const spanText = (x: Pick<Cut, "long" | "start" | "part">): string =>
  !x.long ? "" : openerWhole(x.long) ? `整支 ${Math.round(x.long)} 秒` : `${x.part ? `第 ${x.part} 段 ` : ""}${clock(x.start)}～${clock(openerEnd(x.long, x.start))}`;

function Row({ x, clip, cuts, onPlay, onPick }: { x: Cut; /** 已經放進大卡的那一支。 */ clip?: OpenerClip; cuts: Cuts; onPlay: (x: OpenerClip) => void; onPick: () => void }) {
  const { c, sz, sp } = useTheme();
  const going = x.state === "open" || x.state === "cut" || x.state === "send";
  const span = spanText(x);
  const box = { width: sz(64), height: sz(64), borderRadius: 12, overflow: "hidden", backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" } as const;
  return (
    <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: 16, padding: sp(12), gap: sp(10) }}>
      <View style={{ flexDirection: "row", gap: sp(12), alignItems: "center" }}>
        {clip ? (
          <Press label={`播放「${x.name}」${span}`} onPress={() => onPlay(clip)} style={box}>
            <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}>
              <Img src={clip.pic} w={92} fill fallback="none" />
            </View>
            <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" }}>
              <Icon name="ph-play-fill" size={15} color={c.onInk} fixed />
            </View>
          </Press>
        ) : (
          <View style={box}>
            <Icon name={x.state === "bad" ? "ph-warning-circle-fill" : "ph-film-strip-fill"} size={28} color={x.state === "bad" ? c.danger : c.textMuted} />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, gap: sp(3) }}>
          <Text bold lines={2}>
            {x.name}
          </Text>
          {span ? <Text variant="callout">{span}</Text> : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            {x.state === "done" ? <Icon name="ph-check-circle-fill" size={18} color={c.success} /> : null}
            <Text variant="callout" tone={x.state === "bad" ? "danger" : "muted"}>
              {SAY[x.state]}
              {going && x.ratio ? ` ${Math.round(x.ratio * 100)}%` : ""}
              {x.state === "done" && x.mute ? "・這支沒有聲音" : ""}
            </Text>
          </View>
        </View>
      </View>
      {going ? <ProgressBar value={x.ratio} label={`「${x.name}」${SAY[x.state]}`} /> : null}
      {x.why ? (
        <Text variant="callout" tone="danger">
          {x.why}
        </Text>
      ) : null}
      {x.state === "bad" ? <Button size="small" variant="secondary" icon="refresh" label="再試一次" onPress={() => void cuts.retry(x)} /> : null}
      {x.state === "done" ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(8) }}>
          <Button size="small" icon="ph-play-fill" label="播放" disabled={!clip} onPress={() => clip && onPlay(clip)} />
          {openerWhole(x.long) ? null : (
            <>
              <Button size="small" variant="secondary" icon="dice" label="換一段" onPress={() => void cuts.redo(x, { title: clip?.title })} />
              <Press label={`「${x.name}」自己挑一段`} onPress={onPick} style={{ minHeight: sz(44), justifyContent: "center", paddingHorizontal: sp(6) }}>
                <Text variant="caption" tone="accent" style={{ textDecorationLine: "underline" }}>
                  自己挑一段
                </Text>
              </Press>
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}
