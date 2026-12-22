import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import * as Clipboard from "expo-clipboard";
import { breakAtSlash, URL_WRAP_STYLE, shareUrl, recipeShareText, shareLink, shareReel, shareRecipeText, shareCenter } from "@/lib/share";
import type { ShareMedia, ShareParts } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button, Check, ShareIcon, TopBarButton } from "@/ui";
import { BottomSheet, useSheetDismiss } from "@/ui/bottom-sheet";
import { useQrBright } from "@/lib/qr-bright";
import { flashText } from "@/ui/flash-notice";
import { useApi } from "@/state/session";
import { myInvite, refreshMyInvite } from "@/lib/invite-link";
import { INVITE_GATE_TEXT, useMemberNumberGate } from "@/features/my-lists/member-number-gate";

/**
 * 上方工具列「＋邀請」（杜杜龍 2026-11-20；在分享鈕的左邊，全站可分享的內容頁都放）：
 * 按下去從下方彈出面板：這一頁的 QR Code、網址文字、複製、分享（系統分享選單）。
 * QR Code 在手機上自己產生（不連外部服務、不洩漏網址）。要改外觀只改這個檔案；新增可分享的頁面，在它的上方工具列放 HeaderInvite。
 */
/** 食譜（杜杜龍 2026-11-26）：分享傳整篇食譜文字（名稱、內文、短網址、上傳者），並多一顆「複製食譜文字」。 */
type ShareRecipe = { body: string; uploader?: string; center?: string };
/** beforeOpen＝打開面板前先做的檢查（例如我的最愛第一次分享要先填會員編號）；回 false 就不打開。 */
export function HeaderInvite({ title, path, parts, recipe, permPath, beforeOpen, center, media }: { /** 分享文字標題前面的類型＋長度＋圖示（杜杜龍 2026-12-21）。 */ media?: ShareMedia | null; /** 中心頁：分享文字用中心格式（centerShareMessage）。 */ center?: boolean; /** （2026-12-17 起不再使用：網址預設不帶邀請碼）我自己沒有邀請碼（沒登入等）時網址沿用的邀請碼（例：儲存櫃檔案頁沿用上傳者的，杜杜龍 2026-12-16）。 */ inviteFallback?: string | null; title: string; path: string; /** 分享文字的名稱段落（系列、卡片…；杜杜龍 2026-12-12），沒給就用 title。 */ parts?: ShareParts; recipe?: ShareRecipe; permPath?: string; beforeOpen?: () => Promise<boolean> }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  // 還沒填會員編號的安麗事業經營者：勾「讓對方與我綁定」時才請他填（杜杜龍 2026-12-17：網址預設不帶邀請碼，打開面板不再先問）。
  const numberGate = useMemberNumberGate(refreshMyInvite, INVITE_GATE_TEXT);
  const press = async () => {
    if (beforeOpen && !(await beforeOpen())) return;
    setOpen(true);
  };
  return (
    <>
      <TopBarButton label="邀請" accessibilityLabel="邀請：顯示這一頁的 QR Code 與網址" tone="accent" icon={<QrGlyph size={22} color={c.accent} />} onPress={() => void press()} />
      {open ? <InviteSheet title={title} path={path} parts={parts} media={media} recipe={recipe} permPath={permPath} center={center} onClose={() => setOpen(false)} canBind={async () => !myInvite().needNumber || (await numberGate.check())} /> : null}
      {numberGate.sheet}
    </>
  );
}

/**
 * 不在上方工具列、由別的按鈕打開的同一個邀請面板（杜杜龍 2026-12-21：首頁短影音右側的「分享」鈕＝串接上方工具列的邀請功能模組）。
 */
export function InvitePanel({ title, path, parts, reelSec, onClose }: { title: string; path: string; parts?: ShareParts; /** 從短影音分享：這一段幾秒（分享文字改用短影音的格式，杜杜龍 2026-12-22）。 */ reelSec?: number; onClose: () => void }) {
  const numberGate = useMemberNumberGate(refreshMyInvite, INVITE_GATE_TEXT);
  return (
    <>
      <InviteSheet title={title} path={path} parts={parts} reelSec={reelSec} onClose={onClose} canBind={async () => !myInvite().needNumber || (await numberGate.check())} />
      {numberGate.sheet}
    </>
  );
}

/**
 * 中心／系列頁的「邀請」（杜杜龍 2026-12-09 共用元件：照美力之星課程頁的做法）：
 * QR Code 與網址優先用好看的短網址（/339、寰宇總部＝/hq）；面板裡勾選「改用永久網址」＝`fallback`（2026-12-21 改勾選）
 * （例如 /courses?center=中心名稱，短網址改了也永遠有效）。中心、系列頁一律用它，不要自己組網址。
 */
export function LinkInvite({ kind, value, title, fallback }: { kind: "center" | "series"; value: string; title: string; fallback: string }) {
  const links = useApi<{ kind: string; value: string; slug: string }[]>("/short-links");
  const slug = links.data?.find((l) => l.kind === kind && l.value === value)?.slug;
  return <HeaderInvite title={title} path={slug ? `/${slug}` : fallback} permPath={fallback} center={kind === "center"} />;
}

/**
 * QR Code 示意圖示（杜杜龍 2026-11-21：邀請鈕不再用「＋」，避免和「加入我的最愛」混淆）：
 * 三個角落的定位方塊加幾顆小點，只是示意、不是真的 QR Code。
 */
export function QrGlyph({ size = 22, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Rect x={3} y={3} width={7} height={7} rx={1.2} fill="none" stroke={color} strokeWidth={2} />
      <Rect x={14} y={3} width={7} height={7} rx={1.2} fill="none" stroke={color} strokeWidth={2} />
      <Rect x={3} y={14} width={7} height={7} rx={1.2} fill="none" stroke={color} strokeWidth={2} />
      <Rect x={5.5} y={5.5} width={2} height={2} fill={color} />
      <Rect x={16.5} y={5.5} width={2} height={2} fill={color} />
      <Rect x={5.5} y={16.5} width={2} height={2} fill={color} />
      <Rect x={14} y={14} width={3} height={3} fill={color} />
      <Rect x={18.5} y={14} width={2.5} height={2.5} fill={color} />
      <Rect x={14} y={18.5} width={2.5} height={2.5} fill={color} />
      <Rect x={18} y={18} width={3} height={3} fill={color} />
    </Svg>
  );
}

function InviteSheet({ title, path: mainPath, parts, media, recipe, permPath, onClose, canBind, center, reelSec }: { reelSec?: number; media?: ShareMedia | null; center?: boolean; /** 勾「讓對方與我綁定」前的檢查（還沒填會員編號先請他填）；回 false 就不勾。 */ canBind: () => Promise<boolean>; title: string; path: string; parts?: ShareParts; recipe?: ShareRecipe; permPath?: string; onClose: () => void }) {
  const { c } = useTheme();
  // 永久網址（杜杜龍 2026-12-08；2026-12-21 改成勾選）：預設不勾；勾了＝QR Code、網址、複製、分享都換成 /course/流水號（印刷品用，永遠不變）。
  const [perm, setPerm] = useState(false);
  const path = perm && permPath ? permPath : mainPath;
  const permanent = perm && !!permPath;
  // 網址預設不帶邀請碼（杜杜龍 2026-12-17）；安麗事業經營者勾了「讓對方與我綁定」才加 ?r=（QR Code、網址、複製、分享一起變）。每次打開都是沒勾；永久網址一律不帶。
  const [bind, setBind] = useState(false);
  const business = !!myInvite().business;
  const mode = bind && !permanent;
  const toggleBind = async (v: boolean) => setBind(v && (await canBind()));
  const url = shareUrl(path, mode);
  const copy = async () => {
    try {
      await navigator.clipboard?.writeText(url);
      flashText("已複製連結");
    } catch {
      flashText("無法複製，請長按網址自行複製");
    }
  };
  const share = async () => {
    const r = recipe ? await shareRecipeText({ title, body: recipe.body, path, uploader: recipe.uploader, center: recipe.center }) : reelSec ? await shareReel(title, reelSec, path, mode) : center ? await shareCenter(title, path, mode) : await shareLink(title, path, parts, mode, media); // 統一格式：系列 - 卡片（寰宇行動大學）
    if (r === "copied") flashText("已複製連結");
  };
  return (
    <BottomSheet onClose={onClose}>
      <View style={styles.body}>
        <AppText variant="headline" style={{ textAlign: "center" }} numberOfLines={2}>
          邀請朋友：{title}
        </AppText>
        <QrCode value={url} size={220} />
        <AppText variant="callout" selectable numberOfLines={3} style={{ textAlign: "center", paddingHorizontal: space.md, alignSelf: "stretch", ...(Platform.OS === "web" ? URL_WRAP_STYLE : {}) }}>
          {breakAtSlash(url)}
        </AppText>
        <View style={styles.row}>
          {Platform.OS === "web" ? (
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="複製網址" icon="copy-outline" onPress={copy} fullWidth />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="分享" onPress={share} style={[styles.shareBtn, { backgroundColor: c.accent }]}>
              <ShareIcon size={20} color="#fff" />
              <AppText variant="headline" style={{ color: "#fff" }}>
                分享
              </AppText>
            </Pressable>
          </View>
        </View>
        {permPath && permPath !== mainPath ? (
          // 永久網址改成勾選（杜杜龍 2026-12-21「才不會誤導」）：預設不勾＝短網址；勾了 QR Code、網址、複製、分享都換成永久網址。
          <View style={{ alignSelf: "stretch", paddingHorizontal: space.md }}>
            <Check label="改用永久網址" value={perm} onChange={setPerm} />
            <AppText variant="caption" tone="muted">{perm ? "永久網址永遠不會變，適合印在海報、QR Code。" : "預設是比較短的網址；要印在海報、長期使用可以勾選永久網址。"}</AppText>
          </View>
        ) : null}
        {business ? (
          <View style={{ alignSelf: "stretch", paddingHorizontal: space.md }}>
            <Check label="讓對方與我綁定" value={mode} disabled={permanent} onChange={(v) => void toggleBind(v)} />
            <AppText variant="caption" tone="muted">{permanent ? "永久網址不帶綁定，請先取消勾選「改用永久網址」。" : "如果對方要註冊行動大學 App 會員時，安麗相關的欄位系統會自動帶入跟你填的一樣"}</AppText>
          </View>
        ) : null}
        {recipe ? (
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="複製食譜文字" icon="copy-outline" onPress={() => void Clipboard.setStringAsync(recipeShareText({ title, body: recipe.body, path, uploader: recipe.uploader, center: recipe.center })).then(() => flashText("已複製食譜文字"))} fullWidth />
            </View>
          </View>
        ) : null}
      </View>
      {/* 所有上拉選單一致：底部固定「關閉」鈕（杜杜龍 2026-12-06）。 */}
      <SheetCloseButton onClose={onClose} />
    </BottomSheet>
  );
}

/** QR Code（白底黑點，四周留白；用 SVG 畫，手機與網頁都一樣清楚）。 */
export function QrCode({ value, size }: { value: string; size: number }) {
  useQrBright(); // 顯示 QR Code 時螢幕調到最亮（App）／保持常亮（網頁），杜杜龍 2026-12-10
  // QR 產生器（約 20KB）只有打開邀請面板才下載（2026-11-21 載入速度優化）；下載完之前先顯示白色方塊。
  const [cells, setCells] = useState<{ n: number; d: string } | null>(null);
  useEffect(() => {
    let alive = true;
    void import("qrcode-generator").then(({ default: qrcode }) => {
      const qr = qrcode(0, "M");
      qr.addData(value);
      qr.make();
      const n = qr.getModuleCount();
      let d = "";
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
      if (alive) setCells({ n, d });
    }).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [value]);
  if (!cells) return <View style={{ width: size, height: size, backgroundColor: "#fff", borderRadius: 12 }} accessibilityLabel="QR Code 產生中" />;
  const quiet = 2;
  const box = cells.n + quiet * 2;
  return (
    <View style={{ width: size, height: size, backgroundColor: "#fff", borderRadius: 12 }} accessibilityLabel="QR Code">
      <Svg width={size} height={size} viewBox={`${-quiet} ${-quiet} ${box} ${box}`}>
        <Rect x={-quiet} y={-quiet} width={box} height={box} fill="#fff" />
        <Path d={cells.d} fill="#000" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { alignItems: "center", gap: space.md, paddingVertical: space.md },
  shareBtn: { minHeight: minTouch, borderRadius: radius.md, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm },
  row: { flexDirection: "row", gap: space.sm, alignSelf: "stretch", paddingHorizontal: space.md },
});

/** 面板裡的「關閉」鈕：先滑出再關閉（和點背景、往下拉同一個動畫，杜杜龍 2026-12-22）。 */
function SheetCloseButton({ onClose }: { onClose: () => void }) {
  const dismiss = useSheetDismiss(onClose);
  return <Button variant="cancel" label="關閉" onPress={dismiss} fullWidth />;
}
