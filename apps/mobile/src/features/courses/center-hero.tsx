import { useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeImage as Image } from "@/ui/safe-image";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useThumb } from "@/lib/thumb";
import { resolveUrl, type CoverMediaItem } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { layoutOf } from "@/theme/layout";
import { space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { EdmLightbox, lightboxItem } from "./edm-viewer";
import { artBlocked, useArtGate } from "./art-gate";
import { STAGE_PHONE_H } from "@/ui/stage-frame";
import { CoverEditButton } from "./cover-edit-button";
import { CoverBadges, type CoverStats } from "./cover-stats";
import { CoverCarousel } from "./cover-carousel";
import { SubscribeButton } from "./subscribe";

const NO_SCALE = Platform.OS === "web" ? ({ dataSet: { noScale: "" } } as object) : {};

/**
 * 照片完全展開時的寬與高。手機：左右滿版、高度＝課程卡封面的 STAGE_PHONE_H（杜杜龍 2026-12-09，原本 16:10）。頁面用高度在捲動內容最上方墊出同樣高的空間（Screen 的 heroHeight）。
 * 大螢幕（杜杜龍 2026-11-18）：寬度跟內容寬版一樣（置中），高度最多畫面高度的 42%，橫放平板、電腦不會被照片佔滿整個畫面。
 */
export function centerHeroSize(winW: number, winH: number): { w: number; h: number } {
  const lay = layoutOf(winW, winH);
  // 高度和課程卡／教材卡的封面（StageFrame）同一個設定（杜杜龍 2026-12-09「封面高度要統一、會連動」）：手機＝STAGE_PHONE_H，平板電腦＝16:9。
  if (!lay.large) return { w: winW, h: STAGE_PHONE_H };
  const w = Math.min(winW, lay.wideMax + lay.gutter * 2);
  return { w, h: Math.round(Math.min((w * 9) / 16, winH * 0.42)) };
}
export const centerHeroFull = (winW: number, winH = 10000) => centerHeroSize(winW, winH).h;

/**
 * 中心專屬頁上方的照片（杜杜龍 2026-11-16 選方案 A）：
 * 展開＝左右滿版 16:10、底部暗色漸層、不放中心名稱（上方工具列已有）、左下角訂閱鈕＋點閱次數（不再顯示課程數、章節數）、點封面任意處放大；
 * 往上滑時平順縮成窄橫幅（方案 D：高度 112、左右留白、圓角），往下滑回頂端再展開。沒有上傳照片就用品牌綠色漸層底。
 * 它是蓋在捲動區上面的浮動層（Screen 的 hero），不會改變捲動區大小，所以課程很少時也不會閃動（修正於 2026-11-16）。
 * scrollY 是頁面捲動位移（Screen 的 scrollY）；縮放範圍剛好讓「照片下緣＝展開高度 − 捲動量」，內容第一列永遠接在照片下方。
 */
export function CenterHero({ art, media = [], stats, title, onEditCover, inline = false }: { /** 封面輪播的照片與短片（相簿）；沒有時用 art 單張首頁圖。 */ media?: CoverMediaItem[]; onEditCover?: () => void; stats: CoverStats; art?: { edmUrl: string; coverUrl?: string | null }; title: string; /** 放在一般內容裡（至尊模式中心卡，杜杜龍 2026-11-24）：寬度＝所在欄寬、16:10、圓角、不隨捲動縮小。 */ inline?: boolean }) {
  const { width: winW, height: winH } = useWindowDimensions();
  const thumb = useThumb();
  const [open, setOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const gate = useArtGate(); // 非寰宇限制：不能放大的原因（null＝可以，杜杜龍 2026-12-16）
  const [boxW, setBoxW] = useState(0);
  const images = media.filter((x) => x.kind === "image");
  // 至尊模式（inline）也跟課程卡封面同一個高度：手機 STAGE_PHONE_H，其他 16:9（杜杜龍 2026-12-09）。
  const { w: heroW, h: full } = inline ? { w: boxW, h: layoutOf(winW, winH).large ? Math.round((boxW * 9) / 16) : STAGE_PHONE_H } : centerHeroSize(winW, winH);
  const url = art ? art.coverUrl ?? art.edmUrl : null;
  const frame = inline
    ? { height: boxW ? full : 200, borderRadius: 18 }
    : [heroW < winW ? { alignSelf: "center" as const, width: heroW } : null, { height: full }];
  const hero = (
    <View onLayout={inline ? (e) => setBoxW(Math.round(e.nativeEvent.layout.width)) : undefined} style={[styles.box, url ? { backgroundColor: "#fff" } : null, frame]}>
      {media.length && heroW ? (
        <View style={{ position: "absolute", left: 0, top: 0, width: heroW, height: full }}>
          <CoverCarousel items={media} width={heroW} height={full} paused={openId !== null} onOpen={(id) => artBlocked(gate) || setOpenId(id)} />
        </View>
      ) : url ? (
        <Image source={{ uri: thumb(resolveUrl(url), winW) }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <>
          <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
            <Defs>
              <LinearGradient id="brand" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#2F5D3A" />
                <Stop offset="1" stopColor="#4C8A5B" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#brand)" />
          </Svg>
          {/* 沒有任何照片：直接顯示名稱（杜杜龍 2026-11-21）。 */}
          <View style={styles.nameWrap} pointerEvents="none">
            <AppText variant="title" numberOfLines={2} {...NO_SCALE} style={{ color: "#fff", fontWeight: "900", fontSize: 30, lineHeight: 38, textAlign: "center" }}>
              {title}
            </AppText>
          </View>
        </>
      )}
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
        <Defs>
          <LinearGradient id="shade" x1="0" y1="0.45" x2="0" y2="1">
            <Stop offset="0" stopColor="#000" stopOpacity={0} />
            <Stop offset="1" stopColor="#000" stopOpacity={0.6} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#shade)" />
      </Svg>
      {/* 點封面任意處放大看原始大圖（杜杜龍 2026-11-17：不再放右上角的放大鈕）；與課程 EDM 放大共用同一個 EdmLightbox（分享、下載、拖曳、放大縮小）。 */}
      {art && !media.length ? <Pressable accessibilityRole="button" accessibilityLabel={gate ? `中心首頁圖（${gate}）` : "放大中心首頁圖"} onPress={() => artBlocked(gate) || setOpen(true)} style={StyleSheet.absoluteFill} /> : null}
      {/* 訂閱鈕放左上角（杜杜龍 2026-12-16，與課程頁封面一致，原本在左下角）；右下角照舊是點閱次數（共用封面統計模組 cover-stats.tsx）。 */}
      {stats?.subscribe ? (
        <View style={{ position: "absolute", left: 12, top: 10 }} pointerEvents="box-none">
          <SubscribeButton {...stats.subscribe} />
        </View>
      ) : null}
      <View style={styles.chips} pointerEvents="box-none">
        <CoverBadges stats={{ ...stats, subscribe: undefined }} />
      </View>
      {/* 右上角共用「封面」鈕（CoverEditButton，杜杜龍 2026-12-11：與課程卡同一顆、打開同一個封面面板）。 */}
      {onEditCover ? <CoverEditButton count={media.length} onPress={onEditCover} /> : null}
      {open && art && !media.length ? <EdmLightbox uri={art.edmUrl} title={title} onClose={() => setOpen(false)} /> : null}
      {openId !== null && images.length ? <EdmLightbox uri={images[0]!.url} title={title} items={images.map((x) => lightboxItem(x, title))} index={Math.max(0, images.findIndex((x) => x.id === openId))} onClose={() => setOpenId(null)} /> : null}
    </View>
  );
  // 封面跟著頁面一起上下捲動，不縮小、不釘住（杜杜龍 2026-12-06 永久）。
  return hero;
}

/**
 * 照片下方的中心地址卡：放在捲動內容的最上方（Screen 第一個子元素），跟著內容自然往上捲，滑到縮小的照片後面就消失；
 * 不用高度／透明度動畫，也不用先量高度。點一下開啟 Google 地圖。
 */
export function CenterAddress({ address }: { address: string }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`中心地址：${address}，開啟地圖`}
      onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`).catch(() => undefined)}
      style={[styles.addr, { backgroundColor: c.accentSoft, borderColor: c.border }]}
    >
      <View style={[styles.pin, { backgroundColor: c.accent }]}>
        <Icon name="location" size={16} color={c.textOnAccent} />
      </View>
      <AppText variant="callout" style={{ flex: 1, color: c.accentText, fontWeight: "600" }} numberOfLines={2}>
        {address}
      </AppText>
      <Icon name="chevron-forward" size={18} color={c.accentText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  addr: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: 10, paddingHorizontal: space.md, borderRadius: 14, borderWidth: 1 },
  pin: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  nameWrap: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  box: { overflow: "hidden", backgroundColor: "#2F5D3A", alignSelf: "stretch" },
  chips: { position: "absolute", left: 12, right: 12, bottom: 10 },
});
