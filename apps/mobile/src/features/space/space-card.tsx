/**
 * Line雲端頻道的卡片（杜杜龍 2026-12-21 第二版，規則見 docs/rules/same-space.md）：
 * - 大卡：上方 16:9 縮圖（右下角影片長度；畫面中央那一則影片在網頁上靜音自動播放，右上角可切換靜音）；
 *   下方標題最多 2 行；下一行左邊上傳者頭像（和檔案分享頁名片同一個 SharerAvatar：多張每秒輪換、右下角年資等級泡泡）＋名字＋觀看數・幾天前，
 *   右邊一排緊密的按鈕：讚（和檔案頁同一個 LikePill）、留言（上拉面板只看留言）、加到我的清單（全站統一 RowAddToList）、分享（最右邊）。
 * - 一列兩格（像 YouTube Shorts）：兩張直式縮圖並排，標題疊在縮圖內的下方（白字、底部漸層暗化）。
 */
import { Platform, Pressable, StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { resolveUrl, type SpaceCard } from "@/api/client";
import { useMemberPhotos } from "@/features/avatar/member-avatar";
import { seniorityYears } from "@/features/member-header";
import { RowAddToList } from "@/features/my-lists/add-to-list";
import { LikePill, SharerAvatar } from "@/features/people/person-card";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, ThumbDuration, ThumbFallback } from "@/ui";
import { Icon, type IconName } from "@/ui/icon";
import { SafeImage as Image } from "@/ui/safe-image";
import { ShareIcon } from "@/ui/share-icon";
import { YouTubePlayer } from "@/features/player/youtube-player";
import { SpaceVideo } from "./space-video";
import { agoText, countText, durationText } from "./space-util";

const KIND_ICON: Record<string, IconName> = { video: "play-circle", image: "image", link: "link", file: "document-text" };
const thumbOf = (card: SpaceCard) => (card.thumbUrl ? resolveUrl(card.thumbUrl) : null);

/** 上傳者頭像：優先用他手動上傳的頭像庫（每秒輪換），沒有才用註冊頭像；右下角年資等級泡泡。 */
function OwnerAvatar({ card, size }: { card: SpaceCard; size: number }) {
  const lib = useMemberPhotos(card.ownerSub);
  const photos = lib.length ? lib : card.ownerAvatar ? [resolveUrl(card.ownerAvatar)] : [];
  return <SharerAvatar name={card.ownerName} photos={photos} size={size} level={seniorityYears(card.ownerJoin) ?? 0} />;
}

/** 卡片右邊的小圓鈕（留言、分享）：左右間距緊密。 */
function SmallBtn({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }} style={({ pressed }) => ({ minWidth: 34, height: 34, paddingHorizontal: 2, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2, opacity: pressed ? 0.5 : 1 })}>
      {children}
    </Pressable>
  );
}

/** 16:9 縮圖（沒有縮圖＝App 圖示，左上角標類型）。 */
export function SpaceThumb({ card, playing, muted, onToggleMute }: { card: SpaceCard; playing?: boolean; muted?: boolean; onToggleMute?: () => void }) {
  const { c } = useTheme();
  const dur = durationText(card.durationSec);
  const thumb = thumbOf(card);
  return (
    <View style={{ width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000", overflow: "hidden" }}>
      {thumb ? <Image source={{ uri: thumb }} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }]}><ThumbFallback size={64} /></View>}
      {playing && card.videoUrl ? <SpaceVideo src={resolveUrl(card.videoUrl)} poster={thumb} muted={muted !== false} /> : null}
      {/* YouTube 連結（杜杜龍 2026-12-21）：網頁版滑到畫面中用課程播放頁同一個 YouTubePlayer 靜音自動播放；切換聲音＝重新載入。 */}
      {playing && !card.videoUrl && card.youtubeId && Platform.OS === "web" ? <YouTubePlayer key={muted !== false ? "m" : "s"} videoId={card.youtubeId} muted={muted !== false} fill /> : null}
      {!thumb && !playing ? (
        <View style={{ position: "absolute", top: space.sm, left: space.sm }}>
          <Icon name={KIND_ICON[card.kind] ?? "document"} size={20} color={c.textMuted} />
        </View>
      ) : null}
      {playing && (card.videoUrl || card.youtubeId) && onToggleMute ? (
        <Pressable accessibilityRole="button" accessibilityLabel={muted !== false ? "打開聲音" : "靜音"} onPress={onToggleMute} style={{ position: "absolute", top: space.sm, right: space.sm, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" }}>
          <Icon name={muted !== false ? "volume-mute" : "volume-high"} size={20} color="#fff" />
        </Pressable>
      ) : null}
      {dur ? <ThumbDuration text={dur} /> : null}
    </View>
  );
}

export function SpaceCardView({ card, playing, muted, onToggleMute, onOpen, onOwner, onLike, onComments, onShare }: { card: SpaceCard; playing: boolean; muted: boolean; onToggleMute: () => void; onOpen: () => void; onOwner: () => void; onLike: () => void; onComments: () => void; onShare: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ marginBottom: space.lg }}>
      <Pressable accessibilityRole="link" accessibilityLabel={card.title} onPress={onOpen}>
        <SpaceThumb card={card} playing={playing} muted={muted} onToggleMute={onToggleMute} />
      </Pressable>
      <View style={{ paddingHorizontal: space.md, paddingTop: space.sm, gap: 4 }}>
        <Pressable onPress={onOpen} accessibilityElementsHidden importantForAccessibility="no">
          <AppText variant="headline" numberOfLines={2} style={{ fontWeight: "700" }}>
            {card.title}
          </AppText>
        </Pressable>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
          <Pressable accessibilityRole="link" accessibilityLabel={`${card.ownerName} 的頻道`} onPress={onOwner} style={{ flexDirection: "row", alignItems: "center", gap: space.sm, flex: 1, minWidth: 0, minHeight: 44 }}>
            <OwnerAvatar card={card} size={36} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="callout" numberOfLines={1} style={{ fontWeight: "600" }}>
                {card.ownerName}
              </AppText>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                <Icon name="play-outline" size={11} color={c.textMuted} />
                <AppText variant="caption" tone="muted" numberOfLines={1}>
                  {countText(card.views)} · {agoText(card.createdAt)}
                </AppText>
              </View>
            </View>
          </Pressable>
          {/* 按鈕左右間距緊密（杜杜龍 2026-12-21）：讚、留言、加到我的清單、分享（最右邊）。 */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            <LikePill st={{ liked: card.liked, likes: card.likes }} onPress={onLike} />
            <SmallBtn label={`看留言（${card.comments}）`} onPress={onComments}>
              <Icon name="chatbubble-outline" size={20} color={c.text} />
              {card.comments ? <AppText style={{ fontSize: 12, lineHeight: 14, fontWeight: "700" }}>{countText(card.comments)}</AppText> : null}
            </SmallBtn>
            <RowAddToList target={{ kind: "locker", ref: card.id }} title={card.title} />
            <SmallBtn label="分享" onPress={onShare}>
              <ShareIcon size={20} color={c.text} />
            </SmallBtn>
          </View>
        </View>
      </View>
    </View>
  );
}

/** 底部漸層暗化（一列兩格的標題疊在上面）。 */
function BottomShade() {
  return (
    <Svg pointerEvents="none" width="100%" height="55%" style={{ position: "absolute", left: 0, right: 0, bottom: 0 }} preserveAspectRatio="none" viewBox="0 0 1 1">
      <Defs>
        <LinearGradient id="spaceShade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#000" stopOpacity="0" />
          <Stop offset="1" stopColor="#000" stopOpacity="0.8" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="1" height="1" fill="url(#spaceShade)" />
    </Svg>
  );
}

/** 一列兩格（偶爾穿插，像 YouTube Shorts）：兩張直式縮圖並排，標題白字疊在縮圖內下方。cards 2 或 4 張。 */
export function SpaceGrid({ cards, onOpen }: { cards: SpaceCard[]; onOpen: (card: SpaceCard) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ marginBottom: space.lg, paddingHorizontal: space.md, flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
      {cards.map((x) => {
        const thumb = thumbOf(x);
        const dur = durationText(x.durationSec);
        return (
          <Pressable key={x.id} accessibilityRole="link" accessibilityLabel={x.title} onPress={() => onOpen(x)} style={{ width: "48%", flexGrow: 1 }}>
            <View style={{ width: "100%", aspectRatio: 9 / 16, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
              {thumb ? <Image source={{ uri: thumb }} resizeMode="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors /> : <ThumbFallback size={56} />}
              {dur ? <View style={{ position: "absolute", top: space.xs, right: space.xs, backgroundColor: "rgba(0,0,0,0.6)", borderRadius: 4, paddingHorizontal: 4 }}><AppText style={{ color: "#fff", fontSize: 11, lineHeight: 15, fontWeight: "700" }}>{dur}</AppText></View> : null}
              <BottomShade />
              <View style={{ position: "absolute", left: space.sm, right: space.sm, bottom: space.sm, gap: 2 }}>
                <AppText numberOfLines={2} style={{ color: "#fff", fontSize: 15, lineHeight: 19, fontWeight: "700" }}>
                  {x.title}
                </AppText>
                <AppText numberOfLines={1} style={{ color: "rgba(255,255,255,0.85)", fontSize: 12, lineHeight: 15 }}>
                  {countText(x.views)} 次觀看
                </AppText>
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
