/** 「我的」的格子：前四格大的，其他一列一列。不能用的照樣在，變灰，點了說為什麼；沒登入點任何一格就請他登入。 */
import { useTheme } from "@kit/theme";
import { Card, CardGrid, flashText, Icon, type IconName, Press, Text } from "@kit/ui";
import { useViewer } from "@kit/session";
import { askLogin } from "@kit/ui/ask-login.ts";
import { fitLine } from "@kit/ui/fit-line.ts";
import { barcodeName } from "@shared/am-card.ts";
import { ME_TILES, type MePage, type MeTileKey } from "@shared/walk/me.ts";

type Look = Pick<MePage, "off" | "notes"> & { keys: readonly MeTileKey[]; guest: boolean };

/** 條碼那一格，訪客叫「我的條碼」，其他人叫「Am-Card條碼」。 */
function useTitle(): (key: MeTileKey) => string {
  const kind = useViewer()?.kind;
  return (key) => (key === "pass" ? barcodeName(kind) : ME_TILES[key].title);
}
function pressOf(key: MeTileKey, title: string, off: MePage["off"], guest: boolean): { href: string } | { onPress: () => void } {
  const { href } = ME_TILES[key];
  const why = off[key];
  // 聽課模式不用登入也能用。
  if (guest && key !== "listen") return { onPress: () => askLogin(`登入後就能用「${title}」`, "看過的課、收藏的清單、徽章，換手機都還在。") };
  return why ? { onPress: () => flashText(why) } : { href };
}
export function BigTiles({ keys, off, notes, guest }: Look) {
  const { c, sz, sp, fs, big } = useTheme();
  const titleOf = useTitle();
  return (
    <CardGrid cols={big ? 2 : 4} gap={8}>
      {keys.map((k) => {
        const { icon } = ME_TILES[k];
        const title = titleOf(k);
        const ink = off[k] && !guest ? c.textMuted : c.accentText;
        return (
          <Press key={k} {...pressOf(k, title, off, guest)} label={notes[k] ? `${title}，${notes[k]}` : title} style={{ minHeight: sz(84), borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, alignItems: "center", justifyContent: "center", gap: sp(6), paddingHorizontal: 4, paddingVertical: sp(8), opacity: off[k] && !guest ? 0.6 : 1 }}>
            <Icon name={icon as IconName} size={27} color={ink} />
            <Text fixed bold center style={{ fontSize: fitLine(title, sz(76), fs(14), 11) }}>
              {title}
            </Text>
          </Press>
        );
      })}
    </CardGrid>
  );
}
/** 一張卡片裡的好幾列。 */
export function TileRows({ keys, off, notes, guest }: Look) {
  const titleOf = useTitle();
  return (
    <Card bare gap={0}>
      {keys.map((k, i) => (
        <Row key={k} icon={ME_TILES[k].icon as IconName} title={titleOf(k)} note={notes[k]} dim={!guest && !!off[k]} line={i > 0} {...pressOf(k, titleOf(k), off, guest)} />
      ))}
    </Card>
  );
}
export function Row({ icon, title, note, dim, line = true, href, onPress }: { icon: IconName; title: string; note?: string; dim?: boolean; /** 和上面那一列中間的線。 */ line?: boolean; href?: string; onPress?: () => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press squeeze="row" href={href} onPress={onPress} label={note ? `${title}，${note}` : title} style={{ flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(56), paddingHorizontal: sp(16), paddingVertical: sp(6), borderTopWidth: line ? 1 : 0, borderTopColor: c.border, opacity: dim ? 0.6 : 1 }}>
      <Icon name={icon} size={24} color={dim ? c.textMuted : c.accentText} />
      <Text bold style={{ flex: 1, minWidth: 0 }}>
        {title}
      </Text>
      {note ? (
        <Text variant="callout" tone="muted" style={{ flexShrink: 0 }}>
          {note}
        </Text>
      ) : null}
      <Icon name="chevron-forward" size={18} color={c.textMuted} />
    </Press>
  );
}
