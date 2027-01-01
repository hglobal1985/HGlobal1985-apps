/**
 * 編輯畫面的版面。手機一欄：封面、課名、一列一列的教材，和課程頁同一個樣子；點哪裡改哪裡。
 * 平板、電腦兩欄：左邊內容清單、右邊設定，不用一直開關面板。
 */
import { useRef, useState } from "react";
import { View, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { go } from "@kit/layers";
import { BoxWidth, shadow, useLayout, useSetFloor, useTheme } from "@kit/theme";
import { Button, Icon, lazyPart, Press, Screen, SoundKey, SpecialRules, Text } from "@kit/ui";
import type { StudioCourse } from "@shared/studio.ts";
import { agoText } from "@shared/time.ts";
import { LeaveKey } from "../share/edit-key.tsx";
import { act, removeLessons } from "./actions.ts";
import { AddPanel } from "./add-panel.tsx";
import { DropBlock } from "./block-form.tsx";
import { ClashSheet } from "./clash-sheet.tsx";
import { useChanges, useDesk } from "./desk.ts";
import { Cover, More, Status, Steps, Title } from "./head.tsx";
import { GatherSheet, MoveSheet, OrderSheet, PickBar } from "./move-sheet.tsx";
import { addBlock } from "./order.ts";
import { PanelAside, PanelSheet } from "./panel.tsx";
import { LookTabs } from "./look-tabs.tsx";
import { publish } from "./publish.ts";
import { Rows } from "./rows.tsx";

const VersionsSheet = lazyPart(() => import("./versions-sheet"));
/** 這個寬度以上分兩欄。 */
const TWO = 760;
export type Kept = { n: number; at: number; take: () => void; drop: () => void };
type Props = { kept: Kept | null; onBack: () => void; /** 新的一張卡第一次發布之後。 */ onMade: (course: StudioCourse) => void };

export function Editor(p: Props) {
  const { width } = useLayout();
  const [old, setOld] = useState(false);
  const versions = () => setOld(true);
  return (
    <>
      {width >= TWO ? <Two {...p} width={width} onVersions={versions} /> : <One {...p} onVersions={versions} />}
      <AddPanel />
      <MoveSheet />
      <GatherSheet />
      <OrderSheet />
      <DropBlock />
      <ClashSheet />
      {old ? <VersionsSheet onClose={() => setOld(false)} /> : null}
    </>
  );
}

type Part = Props & { onVersions: () => void };
function One({ kept, onBack, onMade, onVersions }: Part) {
  const desk = useDesk();
  const { sp, sz } = useTheme();
  const safe = useSafeAreaInsets();
  const title = desk.steps.use((s) => s.doc.course.title);
  const picking = desk.picked.use((p) => p !== null);
  const box = useRef<ScrollViewInstance>(null);
  useSetFloor(sz(52) + sp(20) + safe.bottom);
  return (
    <>
      <Screen title={`編輯：${title || "新的卡片"}`} onRefresh={false} bar={false} bare gap={sp(4)} scrollRef={box} hero={<Cover onBack={onBack} />} footer={picking ? <PickBar onDrop={(ids) => removeLessons(desk, ids)} /> : <Send onMade={onMade} />}>
        {kept ? <KeptBar kept={kept} /> : null}
        <Tools onVersions={onVersions} />
        <Special />
        <Title />
        <Content />
      </Screen>
      <PanelSheet />
    </>
  );
}
/** 這張卡跟別的不一樣的地方；沒有就不佔位子。 */
function Special() {
  const { sp } = useTheme();
  const rules = useDesk().course.use((x) => x.special);
  return rules.length ? <View style={{ paddingHorizontal: sp(12), paddingTop: sp(6), paddingBottom: sp(4) }}><SpecialRules rules={rules} /></View> : null;
}
/** 「3 項修改・還沒發布」、復原、重做、更多。 */
function Tools({ onVersions }: { onVersions: () => void }) {
  const { sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: sp(16), paddingRight: sp(6), paddingTop: sp(4) }}>
      <Status />
      <Steps />
      <More onVersions={onVersions} />
    </View>
  );
}
function Content() {
  const desk = useDesk();
  const { c, sz, sp } = useTheme();
  const all = desk.course.use((x) => x.can.materials);
  return (
    <View>
      <LookTabs />
      <Rows />
      {all ? (
        <Press
          onPress={() => {
            const made = addBlock(desk.doc, { title: "" });
            act(desk, "加了一個區塊", () => made.doc);
            desk.open.set({ on: "block", id: made.id });
          }}
          style={{ minHeight: sz(50), marginHorizontal: sp(12), marginTop: sp(10), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}
        >
          <Icon name="ph-plus-bold" size={18} color={c.accentText} />
          <Text bold tone="accent">
            新增一個區塊
          </Text>
        </Press>
      ) : null}
    </View>
  );
}

/** 上次改到一半、手機把網頁關掉了：問要不要接著改。 */
function KeptBar({ kept }: { kept: Kept }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ margin: sp(12), marginBottom: 0, padding: sp(14), borderRadius: 18, backgroundColor: c.warningSoft, gap: sp(10) }}>
      <Text bold>上次改到一半的 {kept.n} 項還在這支手機裡（{agoText(new Date(kept.at).toISOString())}）</Text>
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth size="small" variant="cancel" label="不要了" onPress={kept.drop} />
        </View>
        <View style={{ flex: 1.5 }}>
          <Button fullWidth size="small" label="接著改" onPress={kept.take} />
        </View>
      </View>
    </View>
  );
}

/** 固定在下面的「發布」。沒有修改時旁邊可以打開網頁看。 */
function Send({ onMade, small }: { onMade: Props["onMade"]; small?: boolean }) {
  const desk = useDesk();
  const { sp } = useTheme();
  const { n, dirty } = useChanges();
  const busy = desk.busy.use();
  const path = desk.course.use((x) => x.path);
  const send = <Button fullWidth size={small ? "small" : undefined} loading={busy} disabled={!dirty} label={dirty ? (desk.fresh ? "發布這張新的卡" : `發布 ${n} 項修改`) : "還沒有修改"} onPress={() => void publish(desk, { onMade })} />;
  return (
    <View style={{ flexDirection: "row", gap: sp(10) }}>
      {dirty || desk.fresh ? null : (
        <View style={{ flex: 1 }}>
          <Button fullWidth size={small ? "small" : undefined} variant="secondary" label="看網頁" onPress={() => go(path)} />
        </View>
      )}
      <View style={{ flex: small ? undefined : 1.9, minWidth: small ? 170 : 0 }}>{send}</View>
    </View>
  );
}

function Two({ kept, onBack, onMade, onVersions, width }: Part & { width: number }) {
  const desk = useDesk();
  const { c, sp, sz } = useTheme();
  const safe = useSafeAreaInsets();
  const title = desk.steps.use((s) => s.doc.course.title);
  const picking = desk.picked.use((p) => p !== null);
  // 右邊設定大約四成，最寬 480；清單拿剩下的。
  const right = Math.round(Math.min(480, Math.max(350, width * 0.4)));
  const left = width - right;
  /** 夠寬時課名放在封面右邊，教材清單不用往下捲就看得到。 */
  const beside = left >= 700;
  useSetFloor(safe.bottom);
  const col = { flex: 1, minHeight: 0 } as const;
  return (
    <View style={{ flex: 1, backgroundColor: c.background, minHeight: 0 }}>
      <View style={{ paddingTop: safe.top, backgroundColor: c.surface, boxShadow: shadow.bar, zIndex: 1 }}>
        <View {...({ dataSet: { bar: "top" } } as object)} style={{ minHeight: sz(66), flexDirection: "row", alignItems: "center", gap: sp(6), paddingLeft: sp(10), paddingRight: sp(6) }}>
          {/* 窄的時候放不下課名，下面本來就看得到。 */}
          <Text variant="headline" lines={1} style={{ flex: 1, minWidth: 0 }}>
            {width < 1000 ? "" : title || "新的卡片"}
          </Text>
          <Status inline />
          <Steps />
          <More onVersions={onVersions} />
          <Send onMade={onMade} small />
          <LeaveKey label="退出編輯，回到網頁" onPress={onBack} />
          <SoundKey />
        </View>
      </View>
      <View style={{ ...col, flexDirection: "row" }}>
        <View style={col}>
          <BoxWidth.Provider value={left}>
            <Screen title={`編輯：${title || "新的卡片"}`} onRefresh={false} bar={false} width="read" bare gap={sp(4)} footer={picking ? <PickBar onDrop={(ids) => removeLessons(desk, ids)} /> : undefined}>
              {kept ? <KeptBar kept={kept} /> : null}
              <Special />
              <View style={{ padding: sp(12), paddingBottom: sp(6), flexDirection: beside ? "row" : "column", alignItems: beside ? "center" : "stretch" }}>
                <View style={{ borderRadius: 20, overflow: "hidden", width: beside ? 360 : undefined }}>
                  <Cover />
                </View>
                <View style={{ flex: beside ? 1 : undefined, minWidth: 0, marginTop: beside ? 0 : sp(10), marginHorizontal: beside ? 0 : -sp(12) }}>
                  <Title />
                </View>
              </View>
              <Content />
            </Screen>
          </BoxWidth.Provider>
        </View>
        <View style={{ width: right, backgroundColor: c.surface, borderLeftWidth: 1, borderLeftColor: c.border, minHeight: 0 }}>
          <BoxWidth.Provider value={right}>
            <PanelAside />
          </BoxWidth.Provider>
        </View>
      </View>
    </View>
  );
}
