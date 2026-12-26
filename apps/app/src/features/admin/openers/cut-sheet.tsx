/** 挑 50 秒：自動挑中間一段，可以拖、可以隨機換一段；按「發布」才在這支手機或電腦上剪好、只上傳那一小段。 */
import { useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, choiceSheet, confirmAsk, EmptyState, ErrorLine, Field, flashText, Icon, Img, LoadingRow, type Picked, Press, ProgressBar, Text, undoBar, useSheetDismiss } from "@kit/ui";
import { OPENER_SECONDS, type OpenerCard, type OpenerClip, openerEnd } from "@shared/openers.ts";
import { sizeText } from "@shared/text.ts";
import { clock } from "@shared/time.ts";
import { ClipVideo } from "./clip-video";
import { type Cut, Cuts } from "./cuts.ts";
import { Strip } from "./strip.tsx";

const hush = (name: string) => confirmAsk("這支影片的聲音放不進去", `這個瀏覽器讀不懂「${name}」的聲音格式。可以改用電腦的 Chrome，或 Mac、iPhone 的 Safari 再試一次；也可以先放沒有聲音的。`, "沒有聲音也放");

export function CutSheet({ card, swap, files, onClose }: { card: OpenerCard; swap?: OpenerClip; files: readonly Picked[]; onClose: () => void }) {
  const { sp } = useTheme();
  const cuts = useMemo(() => new Cuts({ kind: card.kind, id: card.id, swap: swap?.id }), [card.kind, card.id, swap?.id]);
  useEffect(() => {
    void cuts.add(files);
    return () => cuts.close();
  }, [cuts, files]);
  const list = cuts.items.use();
  const now = cuts.now.use();
  const [busy, setBusy] = useState(false);
  const x = list.find((k) => k.key === now) ?? list[0];
  const ready = list.filter((k) => k.state === "ready");

  /** 都放好了＝true，面板可以關。 */
  const publish = async (): Promise<boolean> => {
    setBusy(true);
    const { done, undo } = await cuts.publish(hush);
    setBusy(false);
    if (done) void refresh("/admin/openers", "/reels");
    for (const k of cuts.items.get()) if (k.state === "done") cuts.remove(k.key);
    const left = cuts.items.get().filter((k) => k.state !== "bad").length;
    if (done === 1 && undo) undoBar(undo, () => void refresh("/admin/openers", "/reels"));
    else if (done) flashText(`放好 ${done} 支了`, "good");
    return done > 0 && !left;
  };
  const leave = async (): Promise<boolean> => {
    // 按完「發布」要關面板時，畫面可能還沒重畫：一律看現在真正的狀態。
    const waiting = cuts.items.get().filter((k) => k.state === "ready").length;
    if (cuts.busy()) {
      if (!(await confirmAsk("還在上傳", "停下來的話，還沒傳完的那一支不會放進去。", "停下來"))) return false;
      cuts.stop();
      return true;
    }
    if (!waiting) return true;
    const how = await choiceSheet({ title: "還沒發布", message: waiting > 1 ? `挑好的 ${waiting} 支還沒放進去。` : "挑好的這一段還沒放進去。", options: [{ key: "go", label: "發布", tone: "primary" }, { key: "drop", label: "放棄", tone: "danger" }], cancel: "繼續挑" });
    return how === "go" ? publish() : how === "drop";
  };
  return (
    <BottomSheet title={`挑 ${OPENER_SECONDS} 秒`} subtitle={swap ? `${card.name}・換掉「${swap.title}」` : card.name} tall onClose={onClose} beforeClose={leave} footer={<Foot cuts={cuts} x={x} n={ready.length} busy={busy} onGo={publish} />}>
      <View style={{ gap: sp(14), paddingBottom: sp(8) }}>
        {list.length > 1 ? <Many list={list} now={x?.key ?? ""} onPick={cuts.pick} /> : null}
        {x ? <One key={x.key} x={x} cuts={cuts} busy={busy} /> : <EmptyState compact icon="ph-film-strip-fill" title="都處理好了" />}
      </View>
    </BottomSheet>
  );
}
/** 按「發布」：整批剪好、放進去之後才關面板。 */
function Foot({ cuts, x, n, busy, onGo }: { cuts: Cuts; x: Cut | undefined; n: number; busy: boolean; onGo: () => Promise<boolean> }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  if (busy)
    return (
      <View style={{ gap: sp(10) }}>
        <Text center tone="muted">
          {x && x.ratio >= 0.75 ? "正在上傳…" : "正在剪這一段，畫面請先不要關…"}
        </Text>
        <ProgressBar value={x?.ratio ?? 0} />
        <Button fullWidth variant="cancel" label="停下來" onPress={cuts.stop} />
      </View>
    );
  const whole = !x || openerEnd(x.long, 0) >= x.long;
  return (
    <View style={{ flexDirection: "row", gap: sp(10) }}>
      <View style={{ flex: 1 }}>
        <Button fullWidth variant="secondary" icon="dice" label="隨機換一段" disabled={x?.state !== "ready" || whole} onPress={() => cuts.random(x!.key)} />
      </View>
      <View style={{ flex: 1 }}>
        <Button fullWidth label={n > 1 ? `發布（${n} 支）` : "發布"} disabled={!n} onPress={() => void onGo().then((ok) => ok && close())} />
      </View>
    </View>
  );
}
function One({ x, cuts, busy }: { x: Cut; cuts: Cuts; busy: boolean }) {
  const { c, sp } = useTheme();
  if (x.state === "bad")
    return (
      <View style={{ gap: sp(12) }}>
        <ErrorLine message={x.why ?? "這支影片打不開"} />
        <Button variant="secondary" label="拿掉這一支" onPress={() => cuts.remove(x.key)} />
      </View>
    );
  if (x.state === "open")
    return (
      <View>
        <LoadingRow />
        <Text center tone="muted" lines={2}>
          正在讀「{x.name}」
        </Text>
      </View>
    );
  const end = openerEnd(x.long, x.start);
  const off = busy || x.state !== "ready";
  const nudge = (by: number) => cuts.move(x.key, x.start + by);
  return (
    <View style={{ gap: sp(14) }}>
      <View>
        <ClipVideo src={x.uri} from={x.start} to={end} label={x.title || x.name} tall={360} />
        <View style={{ pointerEvents: "none", position: "absolute", left: 0, right: 0, bottom: 10, alignItems: "center" }}>
          <View style={{ backgroundColor: "rgba(0,0,0,0.66)", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 4 }}>
            <Text bold fixed style={{ color: c.onInk }}>
              {clock(x.start)} – {clock(end)}
            </Text>
          </View>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: sp(10), alignItems: "center" }}>
        <Text bold lines={1} style={{ flex: 1 }}>
          {x.name}
        </Text>
        <Text variant="callout" tone="muted">
          {clock(x.long)}・{sizeText(x.size)}
        </Text>
      </View>
      <Strip long={x.long} start={x.start} pics={x.pics} off={off} onChange={(s) => cuts.move(x.key, s)} />
      {x.long > end - x.start ? (
        <View style={{ flexDirection: "row", gap: sp(10) }}>
          <View style={{ flex: 1 }}>
            <Button fullWidth size="small" variant="secondary" icon="ph-arrow-left-bold" label="往前 5 秒" disabled={off || x.start <= 0} onPress={() => nudge(-5)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button fullWidth size="small" variant="secondary" icon="ph-arrow-right-bold" label="往後 5 秒" disabled={off || end >= x.long} onPress={() => nudge(5)} />
          </View>
        </View>
      ) : null}
      {x.why ? <ErrorLine message={x.why} /> : null}
      <Field label="名稱" value={x.title} max={60} disabled={off} placeholder="例如：開場 12 月" onChange={(t) => cuts.name(x.key, t)} />
      <View style={{ backgroundColor: c.accentSoft, borderRadius: 14, padding: sp(14), gap: sp(3) }}>
        <Text bold tone="accent">
          只上傳這 {Math.round(end - x.start)} 秒，約 {Math.max(1, Math.round(((end - x.start) / 50) * 10))} MB
        </Text>
        <Text variant="callout" tone="muted">
          原本的影片留在你的手機或電腦，不會上傳
        </Text>
      </View>
    </View>
  );
}
/** 一次選了好幾支：上面一排小圖，點哪一支就調哪一支。 */
function Many({ list, now, onPick }: { list: readonly Cut[]; now: string; onPick: (key: string) => void }) {
  const { c, sz, sp } = useTheme();
  const icon = { open: null, ready: null, work: "ph-arrow-up-bold", done: "ph-check-circle-fill", bad: "ph-warning-circle-fill" } as const;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: sp(8) }}>
      {list.map((x, i) => (
        <Press key={x.key} role="tab" aria-selected={x.key === now} label={`第 ${i + 1} 支：${x.name}`} onPress={() => onPick(x.key)}>
          <View style={{ width: sz(92), height: sz(56), borderRadius: 11, overflow: "hidden", borderWidth: 3, borderColor: x.key === now ? c.accent : c.border, backgroundColor: c.surfaceMuted }}>
            <Img src={x.pics[3] ?? null} w={92} fill fallback="none" />
            <View style={{ position: "absolute", left: 4, bottom: 3, borderRadius: 6, paddingHorizontal: 5, backgroundColor: "rgba(0,0,0,0.62)", flexDirection: "row", alignItems: "center", gap: 4 }}>
              {icon[x.state] ? <Icon name={icon[x.state]!} size={12} color={c.onInk} fixed /> : null}
              <Text variant="tiny" fixed bold style={{ color: c.onInk }}>
                {i + 1}
              </Text>
            </View>
          </View>
        </Press>
      ))}
    </ScrollView>
  );
}
