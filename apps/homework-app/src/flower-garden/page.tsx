/**
 * 花園（杜杜龍 2026-12-10）：一門課程一座花園，每個人一塊花圃，互相送花感謝。
 * 上方：選課程（預設是自己的課程；沒有課程就看最熱鬧的）、3D／列表切換、⋯ 選單（隱藏我的花圃、最近刪除、匯出 CSV）。
 * 3D 是作者授權的 Kudos Garden 範本（public/flower-garden-3d/），網頁用 iframe、手機 App 用 WebView；跑不動自動換列表模式。
 * 和原本的後花園（/garden）完全分開，可整包移除：見 docs/rules/homework-app.md「花園：移除方法」。
 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/api/client";
import { useFullBleed } from "@/farm/ada-dock";
import { Squish } from "@/farm/fx";
import { Btn, Empty, flash, flashError, Loading, Note, Sheet } from "@/kit";
import { exportCsv } from "@/lib/export-csv";
import { useData } from "@/state/session";
import { Dropdown } from "@/ui/dropdown";
import type { FlowerCourses, FlowerExport, FlowerGardenView, FlowerPlot } from "../../../homework-api/src/flower-garden/contract";
import type { FrameHandle, FrameMsg } from "./bridge";
import { FlowerFrame } from "./frame";
import { FlowerList, INK, PlotSheet, ThankSheet, TrashSheet, useSeenOnce } from "./list";

type Mode = "3d" | "list";
type To = { memberId: string; name: string; mine: boolean };
/** 這台裝置跑不動 3D：這次開 App 期間都直接用列表模式。 */
let noGl = false;
const MODE_KEY = "flower-garden-mode";
function savedMode(): Mode {
  if (noGl) return "list";
  try {
    return Platform.OS === "web" && globalThis.localStorage?.getItem(MODE_KEY) === "list" ? "list" : "3d";
  } catch {
    return "3d";
  }
}
const chip = { backgroundColor: "#fffdf0", borderWidth: 3, borderColor: INK, borderTopLeftRadius: 18, borderTopRightRadius: 10, borderBottomRightRadius: 16, borderBottomLeftRadius: 10 } as const;

function BarBtn({ label, a11y, onPress }: { label: string; a11y: string; onPress: () => void }) {
  return (
    <Squish onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y}>
      <View style={[chip, { minWidth: 48, height: 48, paddingHorizontal: 10, alignItems: "center", justifyContent: "center", backgroundColor: "#fff2b8" }]}>
        <Text style={{ fontSize: 15, fontWeight: "900", color: INK }}>{label}</Text>
      </View>
    </Squish>
  );
}

export default function FlowerGardenPage() {
  useFullBleed();
  const insets = useSafeAreaInsets();
  const q = useLocalSearchParams<{ c?: string; p?: string }>();
  const courses = useData<FlowerCourses>("/flower-garden");
  const [picked, setPicked] = useState<string | null>(null);
  const cid = picked ?? (typeof q.c === "string" && q.c ? q.c : null) ?? courses.data?.defaultId ?? null;
  const view = useData<FlowerGardenView>(cid ? `/flower-garden/${cid}` : null);
  const [mode, setModeRaw] = useState<Mode>(savedMode);
  const [open, setOpen] = useState<"course" | null>(null);
  const [menu, setMenu] = useState(false);
  const [trash, setTrash] = useState(false);
  const [plot, setPlot] = useState<string | null>(typeof q.p === "string" && q.p ? q.p : null);
  const [thank, setThank] = useState<To | null>(null);
  const frame = useRef<FrameHandle | null>(null);
  const me = view.data?.me;
  const setMode = (m: Mode) => {
    setModeRaw(m);
    try {
      if (Platform.OS === "web") globalThis.localStorage?.setItem(MODE_KEY, m);
    } catch {
      /* 不能存就算了 */
    }
  };
  // 3D 模式由 3D 頁面自己開通知卡與花圃；列表模式由這裡處理
  const newCount = useSeenOnce(cid ?? "", me?.newCount, mode === "list" && !!cid, () => void view.reload());
  // 3D 頁面自己開了 ?p= 的花圃，列表模式才用這裡的面板
  useEffect(() => {
    if (mode === "3d") setPlot(null);
  }, [mode]);
  const changed = () => {
    void view.reload();
    void courses.reload();
    frame.current?.send({ hgfg: "reload" });
  };
  const onEvent = (m: FrameMsg) => {
    if (m.hgfg === "fallback") {
      noGl = true;
      setModeRaw("list");
      flash("已改用列表模式", "這台裝置跑 3D 比較吃力，列表模式的內容都一樣；之後可以按上方「3D」再試。");
    } else if (m.hgfg === "changed" || m.hgfg === "seen") {
      void view.reload();
      void courses.reload();
    }
  };
  const toggleHidden = async () => {
    if (!cid || !me) return;
    setMenu(false);
    try {
      await api("POST", `/flower-garden/${cid}/hide`, { hidden: !me.hidden });
      flash(me.hidden ? "已經顯示你的花圃" : "已經隱藏你的花圃", me.hidden ? undefined : "別人看不到你的花圃，你和班主任、助教還看得到。");
      changed();
    } catch (e) {
      flashError(e);
    }
  };
  const exportIt = async () => {
    if (!cid) return;
    setMenu(false);
    try {
      const x = await api<FlowerExport>("GET", `/flower-garden/${cid}/export`);
      // 開頭是 = + - @ 的格子前面加 '，避免 Excel 當成公式執行（那句話是會員輸入的）
      await exportCsv(`花園-${x.title}.csv`, x.rows.map((r) => r.map((v) => (/^[=+\-@]/.test(v) ? `'${v}` : v))));
    } catch (e) {
      flashError(e);
    }
  };

  const list = courses.data?.courses ?? [];
  const cur = list.find((c) => c.id === cid);
  const top = insets.top + 6;
  const bar = (
    <View style={{ paddingTop: top, paddingLeft: 8, paddingRight: 72, paddingBottom: 10, minHeight: top + 70, backgroundColor: "#dff3c8", borderBottomWidth: 3, borderColor: INK, zIndex: 5 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <View style={{ flex: 1, minWidth: 0, maxWidth: 480 }}>
          {list.length ? (
            <Dropdown flow label={`🌸 ${cur?.title ?? "選課程"}`} value={cid ?? ""} options={list.map((c) => ({ value: c.id, label: `${c.mine ? "★ " : ""}${c.title}（${c.flowers} 朵）` }))} open={open === "course"} onOpenChange={(o) => setOpen(o ? "course" : null)} onPick={(v) => { setPicked(v); setPlot(null); setOpen(null); }} />
          ) : (
            <Text style={{ fontSize: 18, fontWeight: "900", color: INK }}>🌸 花園</Text>
          )}
        </View>
        {cid ? <BarBtn label={mode === "3d" ? "列表" : "3D"} a11y={mode === "3d" ? "改用列表模式" : "改用 3D 花園"} onPress={() => setMode(mode === "3d" ? "list" : "3d")} /> : null}
        {cid && me ? <BarBtn label="⋯" a11y="更多功能" onPress={() => setMenu(true)} /> : null}
      </View>
    </View>
  );

  let body;
  if (!courses.data) body = courses.error ? <Note tone="bad">{courses.error}</Note> : <Loading />;
  else if (!cid) body = <Empty title="還沒有任何課程的花園" note="課程開始後，大家就可以在這裡互相送花感謝。" />;
  else if (mode === "3d") body = <FlowerFrame ref={frame} cid={cid} focus={typeof q.p === "string" ? q.p : undefined} onEvent={onEvent} />;
  else if (!view.data) body = view.error ? <Note tone="bad">{view.error}</Note> : <Loading />;
  else
    body = (
      <View style={{ flex: 1 }}>
        {newCount ? (
          <View style={{ margin: 12, marginBottom: 0 }}>
            <Note tone="ok">{`🌸 你有 ${newCount} 朵新花，到你的花圃看看吧！`}</Note>
          </View>
        ) : null}
        <FlowerList view={view.data} onOpen={(p: FlowerPlot) => setPlot(p.memberId)} onThank={(p: FlowerPlot) => setThank(p)} />
      </View>
    );

  return (
    <View style={{ flex: 1, backgroundColor: "#bfe6ff" }}>
      {bar}
      <View style={{ flex: 1 }}>{body}</View>
      {plot && cid && me && mode === "list" ? <PlotSheet cid={cid} memberId={plot} me={me} onClose={() => setPlot(null)} onThank={(p) => { setPlot(null); setThank(p); }} onChanged={changed} /> : null}
      {thank && cid && me ? <ThankSheet cid={cid} to={thank} me={me} onClose={() => setThank(null)} onSent={changed} /> : null}
      {trash && cid ? <TrashSheet cid={cid} onClose={() => setTrash(false)} onChanged={changed} /> : null}
      {menu && me ? (
        <Sheet open onClose={() => setMenu(false)} title="花園">
          {me.inCourse ? <Btn kind="soft" label={me.hidden ? "顯示我的花圃" : "隱藏我的花圃"} onPress={() => void toggleHidden()} /> : null}
          <Btn kind="soft" label="最近刪除" onPress={() => { setMenu(false); setTrash(true); }} />
          {me.canModerate ? <Btn kind="soft" label="匯出這門課程的感謝（CSV）" onPress={() => void exportIt()} /> : null}
          <Text style={{ fontSize: 12, color: INK, opacity: 0.7 }}>
            {me.inCourse ? "每天最多送 5 朵、同一個人一天 1 朵（可以送給自己），大力表揚每週 2 次。" : "你不是這門課程的成員，只能參觀。"}
          </Text>
        </Sheet>
      ) : null}
    </View>
  );
}
