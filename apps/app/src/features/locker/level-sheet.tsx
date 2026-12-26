/**
 * 「誰看得到」：一格一格的圖示，按了就生效；「自訂」在同一個面板下面展開。
 *   <LevelSheet title="這 3 個檔案誰看得到？" now={{ level: "public" }} onPick={(to) => …} onClose={…} />
 * from＝檔案或資料夾的編號：已經是自訂時，展開以前的條件接著改。
 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { askUnsaved } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, Icon, type IconName, Press, Text, useSheetDismiss } from "@kit/ui";
import { type LevelChoice, justMembers, LEVEL_PICKS, levelWord, type LockerLevel, type LockerRule, levelText, type RuleView } from "@shared/locker.ts";
import { levelIcon } from "./parts.tsx";
import { RuleFields } from "./rule-fields.tsx";

type Now = { level: LockerLevel | null; rule?: LockerRule };
export type LevelPick = LockerLevel | "all";
type Props = {
  title: string;
  sub?: string;
  now: Now;
  from?: { file?: string; folder?: string; new?: "line" | "upload" };
  /** 檔案庫沒有「有連結的人」「我的團隊」，多一格「所有會員」。 */
  picks?: readonly LevelPick[];
  /** 上傳的預設才有：「每次都問我」。 */
  ask?: { on: boolean; onPick: () => void };
  onPick: (to: LevelChoice) => void;
  onClose: () => void;
};
type Card = { key: string; icon: IconName; emoji: string; title: string; to: LevelChoice | null };
const SAME: readonly Card[] = [
  { key: "center", icon: "business", emoji: "🏢", title: "相同中心", to: { level: "custom", rule: { sameCenter: true } } },
  { key: "group", icon: "people-circle", emoji: "🤝", title: "相同會後會小組", to: { level: "custom", rule: { sameGroup: true } } },
];
const EVERYONE = levelWord({ level: "custom", all: true });
const ALL: Card = { key: "all", icon: EVERYONE.icon as IconName, emoji: EVERYONE.emoji, title: EVERYONE.title, to: { level: "custom", rule: { members: true } } };
/** 只勾了「相同中心」或「相同會後會小組」的，亮那一格就好。 */
function keyOf(level: LockerLevel | null, rule: LockerRule | undefined): string {
  if (level !== "custom" || !rule) return level ?? "";
  const only = Object.entries(rule).filter(([, v]) => (Array.isArray(v) ? v.length : v));
  if (justMembers(rule)) return "all";
  if (only.length === 1 && only[0]![0] === "sameCenter") return "center";
  if (only.length === 1 && only[0]![0] === "sameGroup") return "group";
  return "custom";
}

export function LevelSheet(p: Props) {
  // 自訂改到一半：關掉以前先問要不要存。
  const [draft, setDraft] = useState<LockerRule | null>(null);
  const saved = useRef(false);
  const leave = () => (saved.current ? Promise.resolve(true) : askUnsaved({ saveLabel: "儲存", save: () => p.onPick({ level: "custom", rule: draft! }) }));
  return (
    <BottomSheet title={p.title} subtitle={p.sub} onClose={p.onClose} beforeClose={draft ? leave : undefined}>
      <Inside {...p} onDraft={setDraft} onSaved={() => (saved.current = true)} />
    </BottomSheet>
  );
}
function Inside({ now, from, picks = LEVEL_PICKS, ask, onPick, onDraft, onSaved }: Props & { onDraft: (r: LockerRule | null) => void; onSaved: () => void }) {
  const { c, sp } = useTheme();
  const close = useSheetDismiss();
  const custom = now.level === "custom";
  const { data } = useApi<RuleView>(custom && from ? withQuery("/locker/rule", from) : null);
  const key = ask?.on ? "ask" : custom && from && !data ? "" : keyOf(now.level, data?.rule ?? now.rule);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (key === "custom") setOpen(true);
  }, [key]);
  const level = (k: LockerLevel): Card => ({ key: k, icon: levelIcon(k), emoji: levelText(k).emoji, title: levelText(k).title, to: { level: k } });
  const cards: Card[] = [...picks.map((k) => (k === "all" ? ALL : level(k))), ...SAME, level("custom"), ...(now.level === "platinum" ? [level("platinum")] : []), ...(ask ? [{ key: "ask", icon: "chatbubble-ellipses" as IconName, emoji: "💬", title: "每次都問我", to: null }] : [])];
  const pick = (x: Card) => {
    if (x.key === "custom") return setOpen(true);
    onSaved();
    if (x.key === "ask") close(ask?.onPick);
    else if (x.to) close(() => onPick(x.to!));
  };
  return (
    <View style={{ gap: sp(14) }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {cards.map((x) => {
          const on = open ? x.key === "custom" : key === x.key;
          return (
            <Press key={x.key} role="radio" aria-checked={on} label={x.title} onPress={() => pick(x)} style={{ flexBasis: "22%", flexGrow: 1, minHeight: 78, borderRadius: 14, borderWidth: 2, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface, alignItems: "center", justifyContent: "center", paddingHorizontal: 3, paddingVertical: 8, gap: 3 }}>
              <Text fixed style={{ fontSize: 25, lineHeight: 32 }}>
                {x.emoji}
              </Text>
              <Text center variant="caption" lines={2} style={{ fontWeight: on ? "700" : "500", color: on ? c.accentText : c.text }}>
                {x.title}
              </Text>
              {on ? (
                <View style={{ position: "absolute", top: 4, right: 4 }}>
                  <Icon name="checkmark-circle" size={17} color={c.accent} fixed />
                </View>
              ) : null}
            </Press>
          );
        })}
      </View>
      {open ? <RuleFields first={custom ? (data ?? null) : null} waiting={custom && !!from && !data} onDraft={onDraft} onSave={(rule) => (onSaved(), close(() => onPick({ level: "custom", rule })))} /> : null}
    </View>
  );
}
