/** 我的 → 設定 → 字幕：按了就生效，上面那一塊馬上看得到長什麼樣子。登入的人每一支手機都一樣。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { AutoFold, Button, Card, Chips, FormBlock, Icon, Press, Screen, SegmentTabs, SwitchRow, Text } from "@kit/ui";
import { useCcFont } from "./fonts";
import { CcLine } from "./line.tsx";
import { ccStyle, setCcStyle } from "./look.ts";
import { CC_COLORS, CC_DEFAULT, CC_FONTS, CC_PRESETS, CC_SIZES, type CcFont, type CcStyle, sameStyle } from "./style.ts";
import { useCcSync } from "./sync.ts";

const BACK = [{ key: "0", label: "沒有底" }, { key: "35", label: "很淡" }, { key: "55", label: "半透明" }, { key: "72", label: "深" }, { key: "100", label: "不透明" }];
const LINES = [{ key: "0", label: "沒有" }, { key: "1", label: "細" }, { key: "2", label: "粗" }] as const;
const PLACES = [{ key: "bottom", label: "影片下方" }, { key: "top", label: "影片上方" }] as const;

export default function CaptionSettings() {
  useCcSync();
  const s = ccStyle.use();
  const { sp } = useTheme();
  const put = (x: Partial<CcStyle>) => setCcStyle({ ...s, ...x });
  return (
    <Screen title="字幕" up="/me/settings" top={<Preview s={s} />}>
      <AutoFold>
        <Button variant="secondary" fullWidth icon="refresh" label="恢復成原本的樣子" disabled={sameStyle(s, CC_DEFAULT)} why="現在就是原本的樣子" onPress={() => setCcStyle(CC_DEFAULT)} />
        <FormBlock title="範本" hint="按一下就整組套用">
          <View style={{ gap: sp(8) }}>
            {CC_PRESETS.map((x) => (
              <Preset key={x.key} label={x.label} note={x.note} style={x.style} on={sameStyle(s, x.style)} />
            ))}
          </View>
        </FormBlock>
        <FormBlock title="文字">
          <View style={{ gap: sp(16) }}>
            <Part title="大小">
              <Chips options={CC_SIZES.map((n) => ({ key: String(n), label: String(n) }))} value={String(s.size)} onChange={(k) => put({ size: Number(k) })} />
            </Part>
            <Part title="顏色">
              <Colors value={s.color} onChange={(color) => put({ color })} />
            </Part>
            <Part title="字體">
              <Fonts value={s.font} onChange={(font) => put({ font })} />
            </Part>
            <View>
              <SwitchRow label="粗體" value={s.bold} onChange={(bold) => put({ bold })} />
              <SwitchRow label="字和字之間寬一點" value={s.spacing === 1} onChange={(on) => put({ spacing: on ? 1 : 0 })} />
            </View>
          </View>
        </FormBlock>
        <FormBlock title="底色和框線">
          <View style={{ gap: sp(16) }}>
            <Part title="字後面的底色">
              <Chips options={BACK} value={String(s.bg)} onChange={(k) => put({ bg: Number(k) })} />
            </Part>
            <Part title="字的框線">
              <SegmentTabs options={LINES} value={String(s.outline) as "0" | "1" | "2"} onChange={(k) => put({ outline: Number(k) as CcStyle["outline"] })} />
            </Part>
            <SwitchRow label="陰影" sub="影片很亮的時候，字比較看得清楚" value={s.shadow} onChange={(shadow) => put({ shadow })} />
          </View>
        </FormBlock>
        <FormBlock title="字幕放哪裡">
          <SegmentTabs options={PLACES} value={s.pos} onChange={(pos) => put({ pos })} />
        </FormBlock>
      </AutoFold>
    </Screen>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <View style={{ gap: 8 }}>
    <Text variant="callout" bold tone="muted">
      {title}
    </Text>
    {children}
  </View>
);

/** 一直停在最上面的樣子：和手機橫放、全螢幕看的時候一樣大。背景有亮有暗，框線和陰影才看得出差別。 */
function Preview({ s }: { s: CcStyle }) {
  const { c, sz } = useTheme();
  return (
    <View aria-label="字幕現在的樣子" style={{ height: sz(172), overflow: "hidden", borderRadius: 12, backgroundColor: c.accent, backgroundImage: `linear-gradient(115deg, ${c.accent} 20%, ${c.gold} 55%, ${c.surface} 80%)`, justifyContent: s.pos === "top" ? "flex-start" : "flex-end", alignItems: "center", padding: 12 } as object}>
      <CcLine text={"大家好，今天要分享\n我為什麼想學得更多"} />
    </View>
  );
}
function Preset({ label, note, style, on }: { label: string; note: string; style: CcStyle; on: boolean }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press role="radio" aria-checked={on} label={`${label}：${note}`} squeeze="row" onPress={() => setCcStyle(style)} style={{ flexDirection: "row", alignItems: "center", gap: sp(12), borderRadius: 12, borderWidth: on ? 2 : 1, margin: on ? 0 : 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface, padding: sp(8) }}>
      <View style={{ width: sz(104), height: sz(52), borderRadius: 8, overflow: "hidden", backgroundColor: "black", alignItems: "center", justifyContent: "center" }}>
        {/* 小圖一律用黑體畫：不可以只是看一眼範本就下載 1 MB 的字體。 */}
        <CcLine text="字幕" style={{ ...style, size: 22, font: "hei" }} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold>{label}</Text>
        <Text variant="caption" tone="muted">
          {note}
        </Text>
      </View>
      {on ? <Icon name="checkmark-circle" size={24} color={c.accentText} /> : null}
    </Press>
  );
}
function Colors({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const { c, sz, big } = useTheme();
  return (
    <View role="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 10 }}>
      {CC_COLORS.map((x) => {
        const on = x.key === value;
        return (
          <Press key={x.key} role="radio" aria-checked={on} label={x.label} onPress={() => onChange(x.key)} style={{ width: big ? "33.3%" : "16.6%", minHeight: 48, alignItems: "center", gap: 3 }}>
            <View style={{ width: sz(44), height: sz(44), borderRadius: 999, borderWidth: on ? 4 : 1, borderColor: on ? c.accent : c.border, backgroundColor: x.key }} />
            <Text variant="caption" bold={on} tone={on ? "accent" : "muted"}>
              {x.label}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}
function Fonts({ value, onChange }: { value: CcFont; onChange: (font: CcFont) => void }) {
  const { c, sz, sp, big } = useTheme();
  const state = useCcFont(value);
  return (
    <View style={{ gap: sp(8) }}>
      <View role="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {(Object.keys(CC_FONTS) as CcFont[]).map((k) => {
          const on = k === value;
          return (
            <Press key={k} role="radio" aria-checked={on} onPress={() => onChange(k)} label={CC_FONTS[k].label} style={{ flexGrow: 1, flexBasis: big ? "45%" : "30%", minHeight: sz(50), borderRadius: 12, borderWidth: on ? 2 : 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface, alignItems: "center", justifyContent: "center" }}>
              <Text bold={on} style={{ fontFamily: CC_FONTS[k].css }}>
                {CC_FONTS[k].label}
              </Text>
            </Press>
          );
        })}
      </View>
      {state === "ready" ? null : (
        <Card bare style={{ padding: sp(10), backgroundColor: c.surfaceMuted }}>
          <Text variant="callout" tone={state === "error" ? "danger" : "muted"} aria-live="polite">
            {state === "error" ? "字體下載不下來，先用黑體顯示；換一次字體再換回來會重新下載。" : "正在下載這個字體（大約 1 MB，只要下載一次）…"}
          </Text>
        </Card>
      )}
    </View>
  );
}
