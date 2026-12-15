/**
 * 繳作業系統的畫面元件入口：全部轉用「共用元件」（packages/ui，與寰宇行動大學同一套；杜杜龍 2026-11-26）。
 * 這個檔案只是把繳作業系統原本的元件名稱接到共用元件上，外觀、行為一律以共用元件為準；
 * 要改設計請改 packages/ui 裡的元件（兩個 App 一起變），不要在這裡另畫樣式。
 * 新畫面可以直接 import 共用元件（例如 "@/ui/button"），不一定要經過這裡。
 */
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, usePathname } from "expo-router";
import type { ReactNode } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from "react-native";
import { choiceSheet, ConfirmSheetHost, confirmSheet as sharedConfirm } from "@/features/confirm";
import { PixelButton, type BoxTone } from "@/farm/pixel-box";
import { PetalBar, Squish } from "@/farm/fx";
import { useFarmTheme, useSkin } from "@/farm/themes";
import { FarmPanel } from "@/farm/ui";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type as typeScale } from "@/theme/tokens";
import { BottomSheet } from "@/ui/bottom-sheet";
import { Check as SharedCheck } from "@/ui/check";
import { DIM_COLOR } from "@/ui/dim-backdrop";
import { EmptyState } from "@/ui/empty-state";
import { ErrorView } from "@/ui/state-views";
import { FlashHost, showFlash } from "@/ui/flash-notice";
import { InAppBrowserBanner } from "@/ui/in-app-banner";
import { NoticeBox } from "@/ui/notice-box";
import { Screen as SharedScreen } from "@/ui/screen";
import { Section as SharedSection } from "@/ui/section";
import { LoadingView } from "@/ui/state-views";
import { Stepper as SharedStepper } from "@/ui/stepper";
import { AppText } from "@/ui/text";
import { TopBar as SharedTopBar } from "@/ui/top-bar";
import { BloomLoader } from "@/farm/bloom-loader";
import { NO_AUTOFILL } from "@/lib/no-autofill";

/** 顏色：一律來自共用設計規範 2.0（theme/tokens.ts）。 */
export function useColors() {
  const { c } = useTheme();
  return {
    bg: c.background,
    card: c.surface,
    fg: c.text,
    muted: c.textMuted,
    line: c.border,
    green: c.accent,
    greenDark: c.accentText,
    greenSoft: c.accentSoft,
    orange: c.warning,
    orangeSoft: c.warningSoft,
    yellow: "#FFD43B",
    danger: c.danger,
    dangerSoft: c.dangerSoft,
    ok: c.success,
    warn: c.warning,
    on: c.textOnAccent,
    dim: DIM_COLOR,
  };
}
export type Palette = ReturnType<typeof useColors>;
export const size = { touch: minTouch, radius: radius.md, card: radius.lg, gap: space.lg, pageMax: 720 };
export const font = {
  page: typeScale.display,
  title: typeScale.title,
  body: typeScale.body,
  small: typeScale.callout,
  tiny: typeScale.caption,
};

export function T({ children, style, muted, bold, small, tiny, numberOfLines }: { children: ReactNode; style?: StyleProp<TextStyle>; muted?: boolean; bold?: boolean; small?: boolean; tiny?: boolean; numberOfLines?: number }) {
  return (
    <AppText variant={small ? "callout" : tiny ? "caption" : "body"} tone={muted ? "muted" : "default"} numberOfLines={numberOfLines} style={[bold && { fontWeight: "700" }, style]}>
      {children}
    </AppText>
  );
}

/** 返回工具列：共用 TopBar。 */
export function TopBar({ title, right }: { title: string; back?: boolean; right?: ReactNode }) {
  // 美國總部亞達城風格：沒有上方工具列。右上角有浮動返回鈕（高約 64），所以頁面標題放在同一條高度裡（左邊、右邊留 76 給返回鈕），
  // 不再留一大塊空白（杜杜龍 2026-12-02）；頁面自己的右側按鈕緊貼標題右邊。
  if (useFarmTheme() === "ada") {
    return <AdaTitleBand title={title} right={right} />;
  }
  return <SharedTopBar title={title} right={right} safeTop />;
}

/** 亞達城風格頁面最上方的標題帶：高度與浮動返回鈕同高，標題在左。 */
function AdaTitleBand({ title, right }: { title: string; right?: ReactNode }) {
  const top = useSafeAreaInsets().top; // 已含根版面加的 6px
  // 左上角有浮動的「班主任回覆」信箱鈕（約 60 寬；信箱頁自己不顯示），標題要讓開，不可被蓋住（杜杜龍 2026-12-02）
  const mailLeft = usePathname() === "/notices" ? 16 : 76;
  return (
    <View style={{ paddingTop: top, minHeight: top + 62, paddingLeft: mailLeft, paddingRight: 76, flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ flex: 1, minHeight: 56, justifyContent: "center" }}>
        {title ? <Text accessibilityRole="header" numberOfLines={2} style={{ fontSize: 24, fontWeight: "900", color: "#4a3a5a" }}>{title}</Text> : null}
      </View>
      {right}
    </View>
  );
}

/**
 * 頁面：共用 Screen。主分頁（back=false）用大標題；其他頁面上方是共用 TopBar。
 * footer 是一列按鈕（左取消、右主要動作）。
 */
export function Screen({ children, title, back = true, right, footer }: { children: ReactNode; title?: string; back?: boolean; right?: ReactNode; footer?: ReactNode; scroll?: boolean }) {
  const bar = footer ? <View style={styles.row}>{footer}</View> : undefined;
  const ada = useFarmTheme() === "ada";
  // 亞達城的浮動 ✕／信箱鈕蓋在右上角：主分頁也要走標題帶（右側預留 76px），頁面自己的右上按鈕才不會被蓋住（杜杜龍 2026-12-02）
  if (!back && !ada) return <SharedScreen title={title} right={right} footer={bar}>{children}</SharedScreen>;
  return (
    <SharedScreen header={false} topBar={title !== undefined || ada ? <TopBar title={title ?? ""} right={right} /> : undefined} footer={bar} gap={space.md}>
      {children}
    </SharedScreen>
  );
}

export function Card({ children, style, onPress, accent }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accent?: boolean }) {
  return (
    <FarmPanel tone={accent ? "green" : "cream"} onPress={onPress} innerStyle={style}>
      {children}
    </FarmPanel>
  );
}

/** 按鈕：像素風（farm/pixel-box.tsx）。取消＝奶油色、主要＝綠、危險＝紅、灰＝木色。 */
type BtnKind = "main" | "cancel" | "danger" | "grey" | "save" | "soft";
const BTN_TONE: Record<BtnKind, BoxTone> = { main: "green", save: "green", cancel: "cream", danger: "red", grey: "wood", soft: "sky" };
export function Btn({ label, onPress, kind = "main", disabled, busy, icon, flex = true, small }: { label: string; onPress: () => void; kind?: BtnKind; disabled?: boolean; busy?: boolean; icon?: string; flex?: boolean; small?: boolean }) {
  return <PixelButton label={busy ? "請稍候…" : label} onPress={onPress} tone={BTN_TONE[kind]} disabled={disabled || busy} small={small} flex={flex} icon={busy ? <BloomLoader size={small ? 26 : 32} /> : icon ? <Ionicons name={icon as never} size={20} color={kind === "cancel" || kind === "grey" || kind === "soft" ? "#3d2412" : "#fff"} /> : undefined} />;
}

export type ChipTone = "plain" | "ok" | "wait" | "bad" | "gold";
const CHIP: Record<ChipTone, { bg: string; fg: string }> = {
  plain: { bg: "#fff0c6", fg: "#4a2c14" },
  ok: { bg: "#bfe58f", fg: "#255f22" },
  wait: { bg: "#ffd9a0", fg: "#8a4a0c" },
  bad: { bg: "#f7b8ae", fg: "#8f2227" },
  gold: { bg: "#f8d35e", fg: "#5e3a1e" },
};
/** 標籤／選項：方方的像素小牌子（可以點的選項選中＝綠底）。 */
export function Chip({ label, tone = "plain", onPress }: { label: string; tone?: ChipTone; onPress?: () => void }) {
  const sk = useSkin();
  const garden = sk.paper;
  const active = !!onPress && tone !== "plain";
  const t = onPress ? (active ? { bg: sk.accent, fg: "#fff" } : CHIP.plain) : CHIP[tone];
  const box = (
    <View style={{ minHeight: onPress ? 40 : 26, paddingHorizontal: onPress ? 14 : 8, justifyContent: "center", backgroundColor: t.bg, borderWidth: sk.hand ? 2.5 : garden ? 1.6 : 2, borderRadius: sk.hand ? 10 : garden ? 14 : 0, borderColor: sk.edge }}>
      <Text style={{ fontSize: onPress ? 15 : 13, fontWeight: "800", color: t.fg }}>{label}</Text>
    </View>
  );
  return onPress ? (
    sk.hand ? (
      <Squish accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress}>{box}</Squish>
    ) : (
      <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress}>
        {box}
      </Pressable>
    )
  ) : (
    box
  );
}

/** 開關：共用勾選框（整列可點）。 */
export function Toggle({ label, value, onChange, note }: { label: string; value: boolean; onChange: (v: boolean) => void; note?: string }) {
  return (
    <View>
      <SharedCheck label={label} value={value} onChange={onChange} />
      {note ? <AppText variant="caption" tone="muted" style={{ marginLeft: 36, marginTop: -6 }}>{note}</AppText> : null}
    </View>
  );
}
export const Check = SharedCheck;

/** 加減數量：共用 Stepper。 */
export function Stepper({ value, onChange, label = "", hint = "", unit = "", min = 0, max = 999 }: { value: number; onChange: (v: number) => void; label?: string; hint?: string; unit?: string; min?: number; max?: number }) {
  return <SharedStepper label={label} hint={hint} value={value} min={min} max={max} step={1} unit={unit} onChange={onChange} />;
}

/** 單選切換：一排像素小牌子，選中的是綠底。 */
export function Seg<K extends string>({ items, value, onChange }: { items: [K, string][]; value: K; onChange: (k: K) => void }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {items.map(([key, label]) => (
        <Chip key={key} label={label} tone={key === value ? "ok" : "plain"} onPress={() => onChange(key)} />
      ))}
    </View>
  );
}

/** 文字輸入：外觀與共用 Field 一致（有標籤時直接用共用 Field）。 */
export function Field(props: TextInputProps & { label?: string }) {
  const { c } = useTheme();
  const sk = useSkin();
  const garden = sk.paper;
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: space.xs }}>
      {label ? <AppText variant="callout" tone="muted">{label}</AppText> : null}
      <TextInput {...NO_AUTOFILL}
        placeholderTextColor={c.textMuted}
        accessibilityLabel={label ?? rest.placeholder}
        {...rest}
        style={[styles.input, typeScale.body, rest.multiline && styles.multiline, { color: c.text, borderColor: sk.edge, borderWidth: sk.hand ? 2.5 : undefined, borderRadius: sk.hand ? 12 : garden ? 10 : 0, backgroundColor: "#fffdf8" }, style]}
      />
    </View>
  );
}

export function Section({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <SharedSection title={title} action={right}>
      {null}
    </SharedSection>
  );
}

const NOTE_TONE = { plain: "info", ok: "success", bad: "danger", wait: "warning" } as const;
export function Note({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "ok" | "bad" | "wait" }) {
  return <NoticeBox tone={NOTE_TONE[tone]} text={typeof children === "string" ? children : String(children ?? "")} />;
}

export function Progress({ value, light }: { value: number; light?: boolean }) {
  const sk = useSkin();
  const garden = sk.paper;
  const blocks = 20;
  const lit = Math.round(Math.max(0, Math.min(1, value)) * blocks);
  if (sk.hand) return <PetalBar value={value} light={light} track={sk.track} trackEdge={sk.trackEdge} lit={sk.petal} litEdge={sk.petalEdge} />;
  if (garden) {
    // 花園手帳：一排花瓣，亮起的是粉紅色
    return (
      <View style={{ flexDirection: "row", gap: 3, alignItems: "center" }}>
        {Array.from({ length: 12 }, (_, i) => (
          <View key={i} style={{ flex: 1, height: 12, borderRadius: 6, backgroundColor: i < Math.round(Math.max(0, Math.min(1, value)) * 12) ? sk.petal : light ? "rgba(255,246,224,0.5)" : sk.track, borderWidth: 1.2, borderColor: i < Math.round(Math.max(0, Math.min(1, value)) * 12) ? sk.petalEdge : sk.trackEdge }} />
        ))}
      </View>
    );
  }
  return (
    <View style={{ height: 16, backgroundColor: light ? "rgba(46,27,16,0.5)" : "#5e3a1e", borderWidth: 2, borderColor: "#2e1b10", padding: 2, flexDirection: "row", gap: 1 }}>
      {Array.from({ length: blocks }, (_, i) => (
        <View key={i} style={{ flex: 1, backgroundColor: i < lit ? (light ? "#f8d35e" : "#74bd3f") : "#7d4d26" }} />
      ))}
    </View>
  );
}

/** 讀取中：共用「灌溉小樹苗」。 */
export const Loading = (_: { label?: string }) => <LoadingView />;

/** 整頁讀取失敗：與行動大學同一個 ErrorView（網站暫時回不出結果＝「網站正在升級中，請3分鐘後再試」升級動畫；找不到、沒有權限才顯示原因）。杜杜龍 2026-12-07。 */
export function LoadFail({ message }: { message: string }) {
  return <ErrorView message={message} />;
}

export function Empty({ title, note, action }: { title: string; note?: string; action?: ReactNode }) {
  return <EmptyState icon={"document-text-outline" as never} title={title} body={note} action={action} />;
}

export function Avatar({ name, url, sizePx = 36 }: { name: string; url?: string | null; sizePx?: number }) {
  const { c } = useTheme();
  if (url) return <Image source={{ uri: url }} style={{ width: sizePx, height: sizePx, borderRadius: sizePx / 2, backgroundColor: c.accentSoft }} />;
  return (
    <View style={{ width: sizePx, height: sizePx, borderRadius: sizePx / 2, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: c.accentText, fontWeight: "700", fontSize: sizePx * 0.4 }}>{(name || "?").slice(0, 1)}</Text>
    </View>
  );
}

/**
 * 上拉面板：共用 BottomSheet（往下滑收起、上一頁＝關閉）。footer＝一列按鈕（左取消、右儲存）。
 * dirty＝面板裡有寫了還沒送出的內容：往下滑、點背景、瀏覽器上一頁、手機返回手勢（都會走 onClose）會先問
 * 「放棄內容／繼續編輯」，不會靜默遺失（杜杜龍 2026-11-26 永久指示）；按面板自己的取消鈕仍直接關閉。
 */
export function Sheet({ open, onClose, title, children, footer, dirty }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; footer?: ReactNode; dirty?: boolean }) {
  if (!open) return null;
  const guarded = async () => {
    if (!dirty) return onClose();
    const pick = await choiceSheet({
      title: "寫的內容還沒送出",
      message: "要放棄剛剛寫的內容，還是繼續編輯？",
      options: [
        { key: "discard", label: "放棄內容並關閉", variant: "dangerSolid" },
        { key: "stay", label: "繼續編輯", variant: "cancel" },
      ],
    });
    if (pick === "discard") onClose();
  };
  return (
    <BottomSheet onClose={guarded}>
      {title ? <AppText variant="title">{title}</AppText> : null}
      <View style={{ gap: space.md }}>{children}</View>
      {footer ? <View style={styles.row}>{footer}</View> : null}
    </BottomSheet>
  );
}

/** 組長／副組長標籤（杜杜龍 2026-12-02：一律放在名字右邊同一列；名單、分組、後花園共用同一種樣子）。 */
export function RoleTag({ isLeader, isVice }: { isLeader?: boolean; isVice?: boolean }) {
  if (isLeader) return <Chip tone="gold" label="組長" />;
  if (isVice) return <Chip tone="ok" label="副組長" />;
  return null;
}

/** 需要確認的動作：共用底部確認面板。 */
/** typeOk＝高度危險動作：要輸入 ok 才能按確定（杜杜龍 2026-11-28 全生態系統規定）。 */
export const confirmSheet = (title: string, message: string, ok: string, danger = false, typeOk = false) => sharedConfirm({ title, message, confirmLabel: ok, danger: danger || typeOk, typeOk });

/** 一句話回饋：共用全螢幕提醒。 */
export function flash(title: string, note?: string, bad?: boolean) {
  showFlash({ title, body: note, bad: !!bad });
}
export const flashError = (e: unknown) => flash((e as Error)?.message || "發生錯誤，請再試一次", undefined, true);

/** 全站提醒與確認面板的掛載點（放在根版面）。 */
export function Hosts({ children }: { children: ReactNode }) {
  return (
    <>
      <InAppBrowserBanner />
      {children}
      <ConfirmSheetHost />
      <FlashHost />
    </>
  );
}

export const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.sm },
  chip: { minHeight: minTouch - 8, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, justifyContent: "center" },
  input: { minHeight: minTouch, borderWidth: 3, borderRadius: 0, paddingHorizontal: space.md },
  multiline: { minHeight: 96, paddingTop: space.md, textAlignVertical: "top" },
});
