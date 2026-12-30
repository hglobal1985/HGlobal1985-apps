/** 最上面：四種身分的卡片（各看得到幾堂、短影音有幾支），和三個工具。 */
import { useState } from "react";
import { View } from "react-native";
import { attempt, go } from "@kit/layers";
import { setViewAs } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, flashText, lazyPart, Press, SheetRow, Text, useSheetDismiss } from "@kit/ui";
import { copyKind, type KindCount } from "@shared/audience.ts";
import { WATCH_KINDS, WATCH_LABEL, type WatchKind } from "@shared/member.ts";
import { count } from "@shared/text.ts";
import { AUDIENCE, type Part } from "./part.ts";

const LogSheet = lazyPart(() => import("../setting/log-sheet"));

export function KindCards({ kind, counts, onPick }: { kind: WatchKind; counts: Record<WatchKind, KindCount>; onPick: (k: WatchKind) => void }) {
  const { c, sp, sz, big } = useTheme();
  return (
    // 手機兩張一排、寬的四張一排；字放很大時一張一排，「堂課」才放得下。
    <View role="radiogroup" aria-label="哪一種身分" style={{ flexDirection: big ? "column" : "row", flexWrap: "wrap", gap: sp(8) }}>
      {WATCH_KINDS.map((k) => {
        const on = k === kind;
        return (
          <Press key={k} role="radio" aria-checked={on} onPress={() => onPick(k)} style={{ flexGrow: 1, flexBasis: big ? undefined : sz(150), minWidth: 0, minHeight: sz(96), justifyContent: "center", gap: 2, paddingHorizontal: sp(12), paddingVertical: sp(10), borderRadius: 20, borderWidth: 2.5, borderColor: on ? c.accent : "transparent", backgroundColor: on ? c.accentSoft : c.surface }}>
            <Text variant="callout" bold lines={1} style={{ color: on ? c.accentText : c.text }}>
              {WATCH_LABEL[k]}
            </Text>
            <Text variant="title" lines={1}>
              {counts[k].courses}
              <Text variant="caption" tone="muted">
                {" "}
                堂課
              </Text>
            </Text>
            <Text variant="caption" tone="muted" lines={1}>
              影片 {count(counts[k].videos)} 支
            </Text>
          </Press>
        );
      })}
    </View>
  );
}
export function KindTools({ kind, edit, dirty }: Part & { dirty: boolean }) {
  const { sp } = useTheme();
  const [open, setOpen] = useState<"copy" | "log" | null>(null);
  const look = () =>
    attempt(() => {
      setViewAs(`kind:${kind}`);
      go("/home");
    });
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
      <Button size="small" variant="secondary" icon="eye-outline" label="用這種身分看看" onPress={look} />
      <Button size="small" variant="secondary" icon="copy-outline" label="照抄別種身分" onPress={() => setOpen("copy")} />
      <Button size="small" variant="secondary" icon="time-outline" label="修改紀錄" onPress={() => (dirty ? flashText("先發布或放棄這次的修改", "bad") : setOpen("log"))} />
      {open === "copy" ? (
        <BottomSheet title={`把「${WATCH_LABEL[kind]}」改成和誰一樣`} subtitle="看得到什麼、短影音的比例都照抄；按發布才生效" onClose={() => setOpen(null)}>
          <CopyRows kind={kind} edit={edit} />
        </BottomSheet>
      ) : null}
      {open === "log" ? <LogSheet group="audience" path={AUDIENCE} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}
function CopyRows({ kind, edit }: Pick<Part, "kind" | "edit">) {
  const close = useSheetDismiss();
  return (
    <>
      {WATCH_KINDS.filter((k) => k !== kind).map((k) => (
        <SheetRow key={k} icon="copy-outline" title={`照抄「${WATCH_LABEL[k]}」`} onPress={() => close(() => edit((d) => copyKind(d, k, kind)))} />
      ))}
    </>
  );
}
