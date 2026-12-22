/** 短影音推薦・百格盤（試用中的新樣式，杜杜龍 2026-12-22 選甲款）：100 個彩色格子，一格就是一支影片。手機直式優先；電腦三種身分並排。 */
import { router } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { REC_WHO, statView, type ReelStats, type RecWho } from "@/api/client";
import { Btn, Card, Head, Ico, IconBtn, LookProvider, Meter, NavRow, OwnTopBar, T, Tag, usePal } from "@/features/skin/kit";
import { useApi } from "@/state/session";
import { leavePage } from "@/lib/nav-trail";
import { DeskSize, useWide } from "@/features/skin/real-size";
import { flashText } from "@/ui/flash-notice";
import { Grid, GroupRow, WHO_ICON, WhoTabs } from "../parts";
import { SayBar } from "../say";
import { Stage, type StageApi } from "../stage";
import type { Studio } from "../use-studio";
import { VideoList } from "../views-kw";
import { LogRows } from "../views";

const back = () => leavePage("/settings");

export function HundredSkin({ data: s }: { data: Studio }) {
  return (
    <LookProvider value="bloom">
      <OwnTopBar />
      <DeskSize>
        <Stage s={s}>{(x) => <Pick s={s} x={x} />}</Stage>
      </DeskSize>
    </LookProvider>
  );
}
const Pick = (a: { s: Studio; x: StageApi }) => (useWide() ? <Wide {...a} /> : <Phone {...a} />);

function Phone({ s, x }: { s: Studio; x: StageApi }) {
  const p = usePal();
  const insets = useSafeAreaInsets();
  const scroll = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void } | null>(null);
  const plan = s.plans[s.who];
  const w = REC_WHO.find((r) => r.key === s.who)!;
  const pick = (id: string) => {
    scroll.current?.scrollTo({ y: 0, animated: true });
    x.setAdjust(id);
  };
  return (
    <View style={{ flex: 1, paddingTop: insets.top, width: "100%", maxWidth: 640, alignSelf: "center" }}>
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 60, paddingLeft: 8, paddingRight: 10 }}>
        <IconBtn name="chevron-back" label="返回" onPress={back} />
        <T size={24} w="800" style={{ flex: 1 }}>短影音推薦</T>
        {s.canUndo ? <IconBtn name="arrow-undo-outline" label="復原上一步" onPress={s.undo} /> : null}
        <IconBtn name="time-outline" label="改過什麼" onPress={() => x.go({ k: "log" })} />
      </View>
      <ScrollView ref={scroll as never} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: x.adjust ? 460 : 24, gap: 12 }}>
        <WhoTabs who={s.who} onPick={s.setWho} />
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <T size={15} color={p.sub}>他滑 100 支，大約會看到</T>
          <T size={15} color={p.sub} lines={1}>{s.who === "non" ? "訪客也用這一套" : s.people ? `目前 ${s.people[s.who]} 位` : ""}</T>
        </View>
        <Grid plan={plan} focus={x.adjust} onPick={pick} />
        <View style={{ borderTopWidth: 1, borderColor: p.line }}>
          {plan.rows.map((r) => <GroupRow key={r.group.id} row={r} onPress={() => pick(r.group.id)} />)}
        </View>
        <Btn kind="soft" icon="add" label="挑標籤，自己分一色" onPress={() => x.go({ k: "pick" })} />
        <Quick s={s} />
        <Links s={s} x={x} whoLabel={w.short} />
      </ScrollView>
      <View style={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: 12, gap: 10, backgroundColor: p.bg, borderTopWidth: 1, borderColor: p.line }}>
        <SayBar s={s} />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Btn flex={1} kind="line" icon="play" label="試滑看看" onPress={() => x.go({ k: "try" })} />
          <Btn flex={1} kind="go" label={s.dirty ? "儲存" : "已儲存"} disabled={!s.dirty} busy={s.saving} onPress={() => void s.save()} />
        </View>
      </View>
    </View>
  );
}

/** 一次整理好幾色的快速鈕。 */
function Quick({ s }: { s: Studio }) {
  const other = REC_WHO.filter((w) => w.key !== s.who);
  const done = (f: () => void, t: string) => () => (f(), flashText(t));
  return (
    <View style={{ gap: 8 }}>
      <Head title="一次改好" />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Tag label="全部平常" onPress={done(s.allNormal, "全部回到平常")} />
        <Tag label="每一色一樣多" onPress={done(s.evenOut, "每一色一樣多")} />
        {other.map((w) => <Tag key={w.key} label={`照抄${w.short}`} onPress={done(() => s.copyFrom(w.key), `和${w.short}一樣了`)} />)}
      </View>
    </View>
  );
}

function Links({ s, x, whoLabel }: { s: Studio; x: StageApi; whoLabel: string }) {
  const kw = s.kw;
  const blocked = s.plans[s.who].blocked;
  return (
    <View>
      <NavRow icon="pricetags-outline" title="關鍵字" note={kw ? (kw.left ? `AI 讀過 ${kw.done}／${kw.total} 支影片` : "AI 都讀過了") : undefined} onPress={() => x.go({ k: "kw" })} />
      <NavRow icon="film-outline" title="影片標籤" note="找一支影片，看它有哪些標籤、改標籤" onPress={() => x.go({ k: "videos" })} />
      {blocked ? <NavRow icon="eye-off-outline" title={`${whoLabel}看不到的影片`} note={`${blocked} 支`} onPress={() => x.go({ k: "blocked", who: s.who })} /> : null}
      <NavRow icon="bar-chart-outline" title="短影音成效" note="哪些有人看完、哪些最常滑走" onPress={() => router.push("/admin/reels-stats")} />
    </View>
  );
}

// ───────────── 電腦版：三種身分並排 ─────────────
function Wide({ s, x }: { s: Studio; x: StageApi }) {
  const p = usePal();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<"mix" | "videos">("mix");
  const tabs: { key: string; label: string; on: boolean; go: () => void }[] = [
    { key: "mix", label: "比例", on: tab === "mix", go: () => setTab("mix") },
    { key: "kw", label: "關鍵字", on: false, go: () => x.go({ k: "kw" }) },
    { key: "videos", label: "影片標籤", on: tab === "videos", go: () => setTab("videos") },
    { key: "stats", label: "成效", on: false, go: () => router.push("/admin/reels-stats") },
  ];
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 72, paddingHorizontal: 24, width: "100%", maxWidth: 1480, alignSelf: "center" }}>
        <IconBtn name="chevron-back" label="返回" onPress={back} />
        <T size={24} w="800">短影音推薦</T>
        <View style={{ flex: 1, flexDirection: "row", justifyContent: "center", gap: 4 }}>
          {tabs.map((t) => (
            <Pressable key={t.key} accessibilityRole="tab" aria-selected={t.on} onPress={t.go} style={{ minHeight: 44, paddingHorizontal: 14, justifyContent: "center" }}>
              <T size={16} w={t.on ? "800" : "500"} color={t.on ? p.ink : p.sub}>{t.label}</T>
            </Pressable>
          ))}
        </View>
        {s.canUndo ? <IconBtn name="arrow-undo-outline" label="復原上一步" onPress={s.undo} /> : null}
        <Btn small kind="line" icon="play" label="試滑看看" onPress={() => x.go({ k: "try" })} />
        <Btn small kind="go" label={s.dirty ? "儲存" : "已儲存"} disabled={!s.dirty} busy={s.saving} onPress={() => void s.save()} />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: x.adjust ? 480 : 32, width: "100%", maxWidth: 1480, alignSelf: "center" }}>
        {tab === "videos" ? <VideoList s={s} go={x.go} onClose={() => setTab("mix")} inline /> : (
          <View style={{ flexDirection: "row", gap: 16, alignItems: "flex-start" }}>
            {REC_WHO.map((w) => <Column key={w.key} s={s} x={x} who={w.key} />)}
            <View style={{ width: 300, gap: 16 }}>
              <SayBar s={s} />
              <MiniStats s={s} />
              <Card>
                <Head title="改過什麼" />
                <LogBox s={s} />
              </Card>
              <Btn kind="soft" icon="add" label="挑標籤，自己分一色" onPress={() => x.go({ k: "pick" })} />
              <Quick s={s} />
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}
function Column({ s, x, who }: { s: Studio; x: StageApi; who: RecWho }) {
  const p = usePal();
  const w = REC_WHO.find((r) => r.key === who)!;
  const on = s.who === who;
  const pick = (id: string) => (s.setWho(who), x.setAdjust(id));
  return (
    <Pressable accessible={false} onPress={() => s.setWho(who)} style={{ flex: 1, minWidth: 0 }}>
      <Card style={{ borderWidth: 3, borderColor: on ? p.ink : "transparent" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: p.soft, alignItems: "center", justifyContent: "center" }}><Ico name={WHO_ICON[w.key]} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={18} w="800" lines={1}>{w.label}</T>
            <T size={13} color={p.sub} lines={1}>{who === "non" ? "訪客也用這一套" : s.people ? `目前 ${s.people[who]} 位` : ""}</T>
          </View>
        </View>
        <Grid plan={s.plans[who]} focus={on ? x.adjust : null} onPick={pick} gap={4} />
        <View>{s.plans[who].rows.map((r) => <GroupRow key={r.group.id} row={r} small onPress={() => pick(r.group.id)} />)}</View>
        {s.plans[who].blocked ? (
          <Pressable accessibilityRole="button" onPress={() => x.go({ k: "blocked", who })} style={{ minHeight: 40, justifyContent: "center" }}>
            <T size={14} w="700" color={p.bad}>擋掉 {s.plans[who].blocked} 支影片　看清單</T>
          </Pressable>
        ) : null}
      </Card>
    </Pressable>
  );
}
function LogBox({ s }: { s: Studio }) {
  const [busy, setBusy] = useState(0);
  const go = async (id: number) => {
    setBusy(id);
    await s.restore(id).catch((e: Error) => flashText(e.message));
    setBusy(0);
  };
  return <LogRows s={s} busy={busy} max={4} small onBack={(id) => void go(id)} />;
}
/** 最近 7 天成效的小卡（完整的在短影音成效頁）。 */
function MiniStats({ s }: { s: Studio }) {
  const p = usePal();
  const res = useApi<ReelStats>("/admin/reels-stats?days=7");
  const v = res.data ? statView(res.data, s.who, false, s.label) : null;
  return (
    <Card>
      <Head title="最近 7 天" note="看完一整段的比例" />
      {!v ? <T size={14} color={p.sub}>{res.error ?? "讀取中…"}</T> : !v.total.shows ? <T size={14} color={p.sub}>這種身分最近還沒有人滑</T> : v.bars.slice(0, 6).map((b) => (
        <View key={b.key} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <T size={14} lines={1}>{b.name}</T>
            <T size={14} w="800">{b.full}%</T>
          </View>
          <Meter pct={b.full} color={b.color} h={8} />
        </View>
      ))}
      <Btn small kind="soft" label="看完整成效" onPress={() => router.push("/admin/reels-stats")} />
    </Card>
  );
}
