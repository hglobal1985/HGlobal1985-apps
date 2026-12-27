/** 收件匣裡的一整份（播放清單、資料夾）：會加幾支、之後多久檢查一次；按一下改設定、挑要哪幾支。 */
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, IconButton, type IconName, Press, Text } from "@kit/ui";
import { TOP_DIR } from "@shared/import-dirs.ts";
import { type FoundItem, SYNC_KINDS, syncEvery, wanted } from "@shared/imports.ts";
import type { IntakeBox, Item } from "../intake-box.ts";
import { DirAgain, DirPicks } from "./dir-tree.tsx";
import { ListSheet } from "./list-sheet.tsx";
import { type ListPlan, pickOf, toAdd, withPick } from "./pour.ts";
import { TypePick } from "./preview.tsx";

export function ListRow({ x, plan, box, here }: { x: Item; plan: ListPlan; box: IntakeBox; here: ReadonlyMap<string, string> | null }) {
  const { c, sz, sp, tint } = useTheme();
  const [open, setOpen] = useState(false);
  const { found } = plan;
  const kind = SYNC_KINDS[found.kind];
  const n = useMemo(() => toAdd(plan, here).length, [plan, here]);
  const name = found.name || kind.label;
  const has = useCallback((i: FoundItem) => (here ? here.has(i.ref) : i.have), [here]);
  const had = found.items.filter(has).length;
  const shown = useMemo(() => wanted(found.items, { ...plan.rule, skipDirs: undefined }), [found, plan.rule]);
  const pick = useMemo(() => pickOf(plan), [plan]);
  const subs = found.dirs?.filter((d) => d.id !== TOP_DIR).length ?? 0;
  const busy = x.state === "wait" || x.state === "busy";
  return (
    <View style={{ borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, padding: sp(10), gap: sp(8), opacity: x.on ? 1 : 0.5 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <Press squeeze="row" label={`${name}的設定`} onPress={() => setOpen(true)} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(10) }}>
          <View style={{ width: sz(52), height: sz(52), borderRadius: 14, backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
            <Icon name={kind.icon as IconName} size={26} color={tint(found.kind === "list" ? "teal" : "blue")} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text bold lines={2} style={{ lineHeight: 20 }}>
              {name}
            </Text>
            <Text variant="caption" tone="muted" lines={2}>
              {busy ? "重新讀取中…" : `${kind.label}・共 ${found.items.length} ${kind.unit}${subs ? `，裡面有 ${subs} 個資料夾` : ""}`}
              {had ? `，已經有 ${had} ${kind.unit}` : ""}
            </Text>
          </View>
        </Press>
        <IconButton icon="ph-x-bold" size={18} label={`拿掉${name}`} onPress={() => box.remove(x.key)} />
      </View>
      {x.state === "bad" ? (
        <Text variant="caption" tone="danger">
          {x.why}
        </Text>
      ) : null}
      <TypePick found={found} rule={plan.rule} onRule={(rule) => box.tune(x.key, { ...plan, rule })} />
      {found.dirs ? <DirPicks items={found.items} dirs={found.dirs} shown={shown} pick={pick} had={has} onPick={(p) => box.tune(x.key, withPick(plan, p))} onMore={() => setOpen(true)} /> : null}
      {found.dirs ? <DirAgain dirs={found.dirs} busy={busy} onAgain={() => box.again(x.key)} /> : null}
      <Press squeeze="row" label="改設定" onPress={() => setOpen(true)} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(48), borderRadius: 12, backgroundColor: c.accentSoft, paddingHorizontal: sp(12) }}>
        <View style={{ flex: 1 }}>
          <Text variant="callout" bold tone="accent">
            {n ? `會加 ${n} ${kind.unit}` : "沒有新的可以加"}
          </Text>
          <Text variant="caption" tone="muted" lines={1}>
            {plan.every ? `${syncEvery(plan.every, plan.weekday)}，有新的自動加` : "只加這一次"}
          </Text>
        </View>
        <Text variant="callout" bold tone="accent">
          設定、挑選
        </Text>
        <Icon name="chevron-forward" size={18} color={c.accentText} />
      </Press>
      {open ? <ListSheet plan={plan} here={here} onChange={(p) => box.tune(x.key, p)} onAgain={() => box.again(x.key)} busy={busy} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}
