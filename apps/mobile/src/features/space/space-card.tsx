/**
 * 同頻空間的卡片（杜杜龍 2026-12-21，版面照 YouTube 手機版首頁的主要內容區）：
 * 上方 16:9 縮圖（右下角影片長度；畫面中央那一則影片在網頁上靜音自動播放，右上角可切換靜音）；
 * 下方標題最多 2 行，第二行左邊上傳者頭像＋名字＋觀看數・幾天前，右邊一排讚、留言、收藏、更多。
 */
import { Pressable, View } from "react-native";
import type { SpaceCard } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, ThumbDuration, ThumbFallback } from "@/ui";
import { Icon, type IconName } from "@/ui/icon";
import { SafeImage as Image } from "@/ui/safe-image";
import { SpaceVideo } from "./space-video";
import { agoText, countText, durationText } from "./space-util";

const KIND_ICON: Record<string, IconName> = { video: "play-circle", image: "image", link: "link", file: "document-text" };

export function Avatar({ name, url, size = 36 }: { name: string; url: string | null; size?: number }) {
  const { c } = useTheme();
  if (url) return <Image source={{ uri: url }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.surfaceMuted }} accessibilityIgnoresInvertColors />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" }}>
      <AppText style={{ color: c.textOnAccent, fontWeight: "800" }}>{(name.trim()[0] ?? "會").toUpperCase()}</AppText>
    </View>
  );
}

function ActBtn({ icon, label, on, onPress, count }: { icon: IconName; label: string; on?: boolean; onPress: () => void; count?: number }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={on === undefined ? undefined : { selected: on }} onPress={onPress} hitSlop={4} style={{ minWidth: 40, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
      <Icon name={icon} size={22} color={on ? c.accent : c.text} />
      {count ? (
        <AppText variant="caption" tone="muted" style={{ fontSize: 10, lineHeight: 12 }}>
          {countText(count)}
        </AppText>
      ) : null}
    </Pressable>
  );
}

/** 縮圖（照片架與卡片共用）。 */
export function SpaceThumb({ card, playing, muted, onToggleMute }: { card: SpaceCard; playing?: boolean; muted?: boolean; onToggleMute?: () => void }) {
  const { c } = useTheme();
  const dur = durationText(card.durationSec);
  return (
    <View style={{ width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000", overflow: "hidden" }}>
      {card.thumbUrl ? <Image source={{ uri: card.thumbUrl }} resizeMode="cover" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} accessibilityIgnoresInvertColors /> : <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center" }}><ThumbFallback size={64} /></View>}
      {playing && card.videoUrl ? <SpaceVideo src={card.videoUrl} poster={card.thumbUrl} muted={muted !== false} /> : null}
      {!card.thumbUrl && !playing ? (
        <View style={{ position: "absolute", top: space.sm, left: space.sm }}>
          <Icon name={KIND_ICON[card.kind] ?? "document"} size={20} color={c.textMuted} />
        </View>
      ) : null}
      {playing && card.videoUrl && onToggleMute ? (
        <Pressable accessibilityRole="button" accessibilityLabel={muted !== false ? "打開聲音" : "靜音"} onPress={onToggleMute} style={{ position: "absolute", top: space.sm, right: space.sm, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" }}>
          <Icon name={muted !== false ? "volume-mute" : "volume-high"} size={20} color="#fff" />
        </Pressable>
      ) : null}
      {dur ? <ThumbDuration text={dur} /> : null}
    </View>
  );
}

export function SpaceCardView({ card, playing, muted, onToggleMute, onOpen, onOwner, onLike, onComment, onSave, onMore }: { card: SpaceCard; playing: boolean; muted: boolean; onToggleMute: () => void; onOpen: () => void; onOwner: () => void; onLike: () => void; onComment: () => void; onSave: () => void; onMore: () => void }) {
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
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          <Pressable accessibilityRole="link" accessibilityLabel={`${card.ownerName} 的頻道`} onPress={onOwner} style={{ flexDirection: "row", alignItems: "center", gap: space.sm, flex: 1, minWidth: 0, minHeight: 44 }}>
            <Avatar name={card.ownerName} url={card.ownerAvatar} />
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
          <View style={{ flexDirection: "row", alignItems: "center", }}>
            <ActBtn icon={card.liked ? "heart" : "heart-outline"} label={card.liked ? "收回讚" : "按讚"} on={card.liked} count={card.likes} onPress={onLike} />
            <ActBtn icon="chatbubble-outline" label="留言" onPress={onComment} />
            <ActBtn icon={card.saved ? "bookmark" : "bookmark-outline"} label={card.saved ? "取消收藏" : "收藏"} on={card.saved} onPress={onSave} />
            <ActBtn icon="ellipsis-vertical" label="更多" onPress={onMore} />
          </View>
        </View>
      </View>
    </View>
  );
}

/** 每 6 則插一次的照片架（2×2 方格，像 YouTube 的 Shorts 架）。 */
export function SpaceShelf({ cards, onOpen }: { cards: SpaceCard[]; onOpen: (card: SpaceCard) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ marginBottom: space.lg, paddingHorizontal: space.md, gap: space.sm }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <Icon name="images" size={20} color={c.danger} />
        <AppText variant="headline" style={{ fontWeight: "800" }}>
          照片
        </AppText>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
        {cards.map((x) => (
          <Pressable key={x.id} accessibilityRole="link" accessibilityLabel={x.title} onPress={() => onOpen(x)} style={{ width: "48%", flexGrow: 1, gap: 4 }}>
            <View style={{ width: "100%", aspectRatio: 9 / 14, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.surfaceMuted }}>
              {x.thumbUrl ? <Image source={{ uri: x.thumbUrl }} resizeMode="cover" style={{ width: "100%", height: "100%" }} accessibilityIgnoresInvertColors /> : <ThumbFallback />}
            </View>
            <AppText variant="callout" numberOfLines={2} style={{ fontWeight: "600" }}>
              {x.title}
            </AppText>
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              {x.ownerName} · {countText(x.views)} 次觀看
            </AppText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
