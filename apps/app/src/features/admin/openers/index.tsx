/** 開場短影音：找課的每一張大卡放幾支代表短片，會員一打開就播。看得到各放了幾支，點進去試播、換掉、收起、刪除。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Card, CardGrid, Chips, EmptyState, ErrorView, Field, flashText, Icon, IconButton, Img, type Picked, pickFiles, Press, SkeletonRows, Text } from "@kit/ui";
import { type CourseHead, HEAD_LABEL } from "@shared/gate.ts";
import { OPENER_MAX, type OpenerBoard, type OpenerCard, type OpenerClip, openerCost, openerRoom, openerSay } from "@shared/openers.ts";
import { norm } from "@shared/text.ts";
import { AdminScreen } from "../screen.tsx";
import { CardSheet, kindText } from "./card-sheet.tsx";
import { CutSheet } from "./cut-sheet.tsx";
import { canCut } from "./cutter";

const keyOf = (x: OpenerCard): string => `${x.kind}:${x.id}`;
type Cutting = { card: string; swap?: OpenerClip; files: readonly Picked[] };
export default function Openers() {
  const { sp } = useTheme();
  const { data, fail, loading, reload } = useApi<OpenerBoard>("/admin/openers", { fresh: 0 });
  const [q, setQ] = useState("");
  const [head, setHead] = useState<CourseHead | "all">("all");
  const [open, setOpen] = useState("");
  const [cut, setCut] = useState<Cutting | null>(null);
  const items = data?.items ?? [];
  const list = items.filter((x) => (head === "all" || x.head === head) && norm(x.name).includes(norm(q)));
  const at = (key: string) => items.find((x) => keyOf(x) === key);
  const [card, cutting] = [at(open), cut && at(cut.card)];

  const pick = async (x: OpenerCard, swap?: OpenerClip) => {
    if (!canCut()) return flashText("這個瀏覽器不能剪影片，請更新手機，或改用電腦的 Chrome", "bad");
    const room = swap ? 1 : openerRoom(x);
    const got = await pickFiles({ accept: "video/*", many: room > 1 });
    if (!got.length) return;
    if (got.length > room) flashText(`這張大卡還可以放 ${room} 支，先放前 ${room} 支`);
    got.slice(room).forEach((f) => f.forget());
    setCut({ card: keyOf(x), swap, files: got.slice(0, room) });
  };
  return (
    <AdminScreen code="openers" onRefresh={reload}>
      {loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <>
          <Totals items={items} />
          <Field kind="search" value={q} onChange={setQ} placeholder="搜尋系列或品牌" clearable />
          <Chips options={[{ key: "all", label: "全部" }, ...(["courses", "amway", "brands"] as const).map((key) => ({ key, label: HEAD_LABEL[key].replace("安麗", "") }))]} value={head} onChange={(v) => setHead(v as typeof head)} />
          {list.length ? (
            <CardGrid min={340} max={3}>
              {list.map((x) => (
                <Row key={keyOf(x)} x={x} onOpen={() => setOpen(keyOf(x))} onAdd={() => void pick(x)} />
              ))}
            </CardGrid>
          ) : (
            <EmptyState icon="ph-film-strip-fill" title="找不到這個系列或品牌" compact />
          )}
        </>
      )}
      <View style={{ height: sp(4) }} />
      {card ? <CardSheet card={card} onPick={(swap) => void pick(card, swap)} onClose={() => setOpen("")} /> : null}
      {cut && cutting ? <CutSheet key={cutting.id} card={cutting} swap={cut.swap} files={cut.files} onClose={() => setCut(null)} /> : null}
    </AdminScreen>
  );
}
function Totals({ items }: { items: readonly OpenerCard[] }) {
  const { c, sp } = useTheme();
  const clips = items.flatMap((x) => x.clips);
  const cell = (big: string, small: string) => (
    <View style={{ flex: 1, alignItems: "center", gap: sp(2) }}>
      <Text variant="headline" fixed style={{ color: c.textOnAccent }}>
        {big}
      </Text>
      <Text variant="callout" fixed style={{ color: c.textOnAccent, opacity: 0.86 }}>
        {small}
      </Text>
    </View>
  );
  return (
    <View style={{ flexDirection: "row", backgroundColor: c.accent, borderRadius: 18, paddingVertical: sp(16) }}>
      {cell(String(items.length), "大項目")}
      {cell(String(clips.length), "支短片")}
      {cell(openerCost(clips.reduce((n, x) => n + x.bytes, 0)), "每月費用")}
    </View>
  );
}
function Row({ x, onOpen, onAdd }: { x: OpenerCard; onOpen: () => void; onAdd: () => void }) {
  const { c, sz, sp } = useTheme();
  const n = x.clips.length;
  const full = n >= OPENER_MAX;
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
        <Press label={`${x.name}，${openerSay(n)}`} onPress={onOpen} style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
            <View style={{ width: sz(66), height: sz(66), borderRadius: 14, overflow: "hidden", backgroundColor: c.surfaceMuted }}>
              <Img src={x.pic?.src ?? null} rect={x.pic?.rect} w={66} fill fit={x.logo ? "contain" : "cover"} />
            </View>
            <View style={{ flex: 1, gap: sp(3) }}>
              <Text variant="headline" lines={1}>
                {x.name}
              </Text>
              <Text variant="caption" tone="muted" lines={1}>
                {kindText(x)}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                {Array.from({ length: OPENER_MAX }, (_, i) => (
                  <View key={i} style={{ width: 16, height: 7, borderRadius: 4, backgroundColor: i < n ? (x.clips[i]!.hidden ? c.warning : c.success) : c.track }} />
                ))}
                <Text variant="caption" tone="muted" style={{ marginLeft: 5 }}>
                  {openerSay(n)}
                </Text>
              </View>
            </View>
          </View>
        </Press>
        {full ? <Icon name="ph-check-circle-fill" size={34} color={c.success} /> : <IconButton icon="ph-plus-bold" look="solid" label={`幫「${x.name}」選影片`} onPress={onAdd} />}
      </View>
    </Card>
  );
}
