import { useState, type ReactNode } from "react";
import { Stack } from "expo-router";
import { Pressable, View } from "react-native";
import { useBlockOrder } from "@/lib/block-order";
import { captionFontLabel, ensureCaptionFont, useCaptionFont } from "@/features/player/caption-fonts";
import { CaptionText } from "@/features/player/caption-text";
import { CAPTION_COLORS, CAPTION_DEFAULT, CAPTION_FONTS, CAPTION_PRESETS, getCaptionStyle, sameCaptionStyle, setCaptionStyle, useCaptionStyle, type CaptionFont, type CaptionStyle } from "@/features/player/caption-style";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { flashText } from "@/ui/flash-notice";
import { AppText, Button, Card, Check, Chips, Icon, Screen, SegmentTabs, TopBarButton } from "@/ui";

/**
 * 字幕設定（杜杜龍 2026-12-17）：會員與訪客都可以用，調 CC 字幕的大小、顏色、字體、底色、框線、陰影、位置；
 * 三種範本一按套用；上方的預覽圖固定在最上面、改什麼馬上看得到。按了就生效（記在這台裝置），沒有儲存鈕。
 * 樣式的定義與存放只有一份：packages/ui/src/features/player/caption-style.ts。
 */
const SAMPLE = "大家好，今天要分享的是";
const SIZE_OPTS = [
  { key: "auto", label: "照網站預設" },
  { key: "0", label: "特小" },
  { key: "1", label: "小" },
  { key: "2", label: "中" },
  { key: "3", label: "大" },
  { key: "4", label: "特大" },
  { key: "5", label: "超大" },
];
const BG_OPTS = [
  { key: "0", label: "沒有底" },
  { key: "35", label: "很淡" },
  { key: "55", label: "半透明" },
  { key: "72", label: "深" },
  { key: "100", label: "不透明" },
];
/** 假的影片畫面：左暗右亮，深色淺色背景上的效果都看得到。 */
const SCENE = { backgroundImage: "linear-gradient(105deg, #14232b 0%, #2d5a4a 42%, #9fc5a8 70%, #f1ead2 100%)" } as object;

function Preview({ st, height, scale = 1, text = SAMPLE }: { st: CaptionStyle; height: number; scale?: number; text?: string }) {
  return (
    <View style={[{ height, backgroundColor: "#24443a", overflow: "hidden", justifyContent: st.pos === "top" ? "flex-start" : "flex-end", alignItems: "center", padding: 10 * scale }, SCENE]}>
      <CaptionText text={text} style={st} scale={scale} />
    </View>
  );
}

/** 字體下面那一行：裝置有內建就直接用；沒有就自動下載免費開源字型，顯示下載進度（杜杜龍 2026-12-17）。 */
function FontNote({ font }: { font: CaptionFont }) {
  const { c } = useTheme();
  const f = useCaptionFont(font);
  if (font === "hei") return <AppText variant="caption" tone="muted">黑體用的是這台裝置內建的字。</AppText>;
  const name = `${CAPTION_FONTS[font].label}（${captionFontLabel(font)}）`;
  if (f.state === "error")
    return (
      <Pressable accessibilityRole="button" onPress={() => ensureCaptionFont(font)}>
        <AppText variant="caption" style={{ color: c.danger }}>字型下載失敗，可能是網路不穩。點這裡再試一次。</AppText>
      </Pressable>
    );
  if (f.state === "loading" || f.state === "idle")
    return (
      <View style={{ gap: 4 }}>
        <AppText variant="caption" tone="muted">這台裝置沒有這種字，正在下載免費字型 {name}… {f.pct}%</AppText>
        <View accessibilityRole="progressbar" style={{ height: 8, borderRadius: 4, backgroundColor: c.surfaceMuted, overflow: "hidden" }}>
          <View style={{ width: `${f.pct}%`, height: "100%", backgroundColor: c.accent }} />
        </View>
      </View>
    );
  return <AppText variant="caption" tone="muted">{f.state === "local" ? "這台裝置有內建這種字，直接使用。" : `已下載免費字型 ${name}，存在這台裝置，之後不用再下載。`}</AppText>;
}

/** 這一頁的四個區塊（排序用的名字，存進全站「區塊順序」那一份；改名會讓舊的順序失效）。 */
const BLOCKS = ["字幕設定：範本", "字幕設定：文字", "字幕設定：底色與框線", "字幕設定：位置"] as const;
type BlockKey = (typeof BLOCKS)[number];

export default function CaptionSettingsScreen() {
  const { c } = useTheme();
  const st = useCaptionStyle();
  const put = (p: Partial<CaptionStyle>) => setCaptionStyle({ ...getCaptionStyle(), ...p });
  // 區塊上下移動（杜杜龍 2026-12-17）：只有超級管理員在上方工具列看得到「編輯」，按了每個區塊上面出現上移／下移；排好的順序全站每個人都一樣。
  const bo = useBlockOrder();
  const [editing, setEditing] = useState(false);
  const rank = (k: string) => { const i = bo.order.indexOf(k); return i < 0 ? 1e6 + BLOCKS.indexOf(k as BlockKey) : i; };
  const sorted = [...BLOCKS].sort((a, b) => rank(a) - rank(b));
  const move = (k: BlockKey, dir: -1 | 1) => {
    const i = sorted.indexOf(k);
    const j = i + dir;
    if (j < 0 || j >= sorted.length) return;
    const next = [...sorted];
    [next[i], next[j]] = [next[j], next[i]];
    bo.save([...bo.order.filter((x) => !(BLOCKS as readonly string[]).includes(x)), ...next]);
  };
  const block = (k: BlockKey, body: ReactNode) => {
    const i = sorted.indexOf(k);
    return (
      <View key={k} style={{ order: i, gap: space.xs } as object}>
        {editing ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
            <AppText numberOfLines={1} style={{ flex: 1, fontWeight: "700", color: c.accentText }}>{k.replace("字幕設定：", "")}</AppText>
            {([[-1, "上移", "arrow-up"], [1, "下移", "arrow-down"]] as const).map(([d, label, icon]) => {
              const off = d < 0 ? i === 0 : i === sorted.length - 1;
              return (
                <Pressable key={label} accessibilityRole="button" accessibilityLabel={`${k.replace("字幕設定：", "")}區塊${label}`} disabled={off} onPress={() => move(k, d)} style={{ minHeight: 48, minWidth: 92, borderRadius: 24, borderWidth: 2, borderColor: c.accent, backgroundColor: c.surface, opacity: off ? 0.35 : 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 }}>
                  <Icon name={icon} size={20} color={c.accentText} />
                  <AppText style={{ fontWeight: "800", color: c.accentText }}>{label}</AppText>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {body}
      </View>
    );
  };
  return (
    <Screen
      header={false}
      stage={
        <View style={{ backgroundColor: c.background, borderBottomWidth: 1, borderBottomColor: c.border }}>
          <Preview st={st} height={170} />
          <AppText variant="caption" tone="muted" style={{ textAlign: "center", paddingVertical: 6 }}>即時預覽：下面改什麼，這裡馬上跟著變</AppText>
        </View>
      }
    >
      {bo.canEdit ? <Stack.Screen options={{ headerRight: () => (editing ? <TopBarButton label="完成" accessibilityLabel="完成調整區塊順序" iconName="checkmark" onPress={() => setEditing(false)} /> : <TopBarButton label="編輯" accessibilityLabel="調整區塊順序（管理員）" iconName="create-outline" onPress={() => setEditing(true)} />) }} /> : null}
      {editing ? <AppText variant="caption" tone="muted">按「上移／下移」調整區塊的先後，按了就存，全站每個人看到的順序都會跟著變。</AppText> : null}
      <View style={{ gap: space.md }}>
      {block(BLOCKS[0], <Card>
        <AppText variant="headline">範本（按一下直接套用）</AppText>
        <View style={{ flexDirection: "row", gap: space.sm }}>
          {CAPTION_PRESETS.map((p) => {
            const on = sameCaptionStyle(st, p.style);
            return (
              <Pressable key={p.key} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`套用範本：${p.label}`} onPress={() => { setCaptionStyle(p.style); flashText(`已套用「${p.label}」`); }} style={{ flex: 1, minWidth: 0, borderRadius: radius.md, borderWidth: 2, borderColor: on ? c.accent : c.border, overflow: "hidden", backgroundColor: c.surface }}>
                <Preview st={p.style} height={64} scale={0.5} text="字幕範例" />
                <View style={{ padding: 6, gap: 2 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    {on ? <Icon name="checkmark-circle" size={16} color={c.accent} /> : null}
                    <AppText numberOfLines={1} style={{ fontWeight: "700", flexShrink: 1 }}>{p.label}</AppText>
                  </View>
                  <AppText variant="caption" tone="muted" numberOfLines={2}>{p.note}</AppText>
                </View>
              </Pressable>
            );
          })}
        </View>
      </Card>)}

      {block(BLOCKS[1], <Card>
        <Chips title="字體大小" options={SIZE_OPTS} value={st.size == null ? "auto" : String(st.size)} onChange={(k) => put({ size: k === "auto" ? null : Number(k) })} />
        <AppText variant="headline">字的顏色</AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          {CAPTION_COLORS.map((o) => {
            const on = st.color === o.key;
            return (
              <Pressable key={o.key} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`字的顏色：${o.label}`} onPress={() => put({ color: o.key })} style={{ alignItems: "center", gap: 2, minWidth: 48 }}>
                <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: o.key, borderWidth: on ? 4 : 1, borderColor: on ? c.accent : c.border, alignItems: "center", justifyContent: "center" }}>
                  {on ? <Icon name="checkmark" size={20} color={o.key === "#111111" ? "#fff" : "#111"} /> : null}
                </View>
                <AppText variant="caption" tone={on ? undefined : "muted"}>{o.label}</AppText>
              </Pressable>
            );
          })}
        </View>
        <AppText variant="headline">字體</AppText>
        {/* 六款字體一列三個、共兩列（杜杜龍 2026-12-17）；六個擠不進一列切換鈕，所以用格子。 */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          {(Object.keys(CAPTION_FONTS) as CaptionFont[]).map((k) => {
            const on = st.font === k;
            return (
              <Pressable key={k} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`字體：${CAPTION_FONTS[k].label}`} onPress={() => put({ font: k })} style={{ flexBasis: "30%", flexGrow: 1, minHeight: 48, borderRadius: 12, borderWidth: 2, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : "transparent", alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
                <AppText numberOfLines={1} style={{ fontWeight: on ? "700" : "400" }}>{CAPTION_FONTS[k].label}</AppText>
              </Pressable>
            );
          })}
        </View>
        <FontNote font={st.font} />
        <Check label="粗體" value={st.bold} onChange={(v) => put({ bold: v })} />
        <Check label="字距加寬（字和字之間鬆一點）" value={!!st.spacing} onChange={(v) => put({ spacing: v ? 1 : 0 })} />
      </Card>)}

      {block(BLOCKS[2], <Card>
        <Chips title="字幕底色（深淺）" options={BG_OPTS} value={BG_OPTS.some((o) => o.key === String(st.bg)) ? String(st.bg) : null} onChange={(k) => put({ bg: Number(k) })} />
        <AppText variant="caption" tone="muted">白字或彩色字配黑底；選黑字時會自動改成白底。</AppText>
        <AppText variant="headline">框線（字的外框）</AppText>
        <SegmentTabs options={[{ key: "0", label: "沒有" }, { key: "1", label: "細" }, { key: "2", label: "粗" }]} value={String(st.outline)} onChange={(k) => put({ outline: Number(k) as 0 | 1 | 2 })} />
        <Check label="陰影（字的後面加一層影子）" value={st.shadow} onChange={(v) => put({ shadow: v })} />
      </Card>)}

      {block(BLOCKS[3], <Card>
        <AppText variant="headline">字幕位置</AppText>
        <SegmentTabs options={[{ key: "bottom", label: "影片下方" }, { key: "top", label: "影片上方" }]} value={st.pos} onChange={(k) => put({ pos: k as "bottom" | "top" })} />
        <AppText variant="caption" tone="muted">影片本身下面已經有字的時候，可以改放上方，兩邊的字才不會疊在一起。</AppText>
      </Card>)}
      </View>

      <Button variant="secondary" label="恢復原本的樣子" icon="refresh-outline" disabled={sameCaptionStyle(st, CAPTION_DEFAULT)} onPress={() => { setCaptionStyle(CAPTION_DEFAULT); flashText("已恢復原本的字幕樣式"); }} fullWidth />
      <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>設定記在這台裝置上，課程影片和 Line儲存櫃的影片都會套用。播放時按播放器上的 CC 鈕開關字幕。</AppText>
    </Screen>
  );
}
