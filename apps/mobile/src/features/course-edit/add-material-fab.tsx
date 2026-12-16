import { useFeature } from "@/lib/app-mode";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useLayoutEffect, useRef, useState, type ElementRef } from "react";
import { Animated, Platform, Pressable, StyleSheet, View } from "react-native";
import { useFloatVersion, useRegisterFab, visibleFloat } from "@/lib/fab-registry";
import { FLOAT_GAP, FLOAT_INSET, FLOAT_SIZE } from "@/ui/scroll-top";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, dimStyle } from "@/ui";

export type AddKind = "course" | "list" | "schedule" | "announce" | "photos" | "activity" | "material" | "upload" | "cover" | "recipe" | "album" | "lockerUpload" | "lockerLink" | "lockerFolder" | "person";

const OPTIONS: { key: AddKind; label: string; sub?: string; icon: React.ComponentProps<typeof Ionicons>["name"] }[] = [
  // 杜杜龍 2026-11-20：只剩一種「教材卡」（不再分清單卡／課程卡）。
  { key: "course", label: "新增教材卡", icon: "school-outline" },
  // 相簿頁（杜杜龍 2026-12-09）：在目前畫面新增相簿（可多層）；超級管理員，中心底下另外開放給該中心能管相片的人。
  { key: "album", label: "新增相簿", icon: "albums-outline" },
  // 教材卡頁面（編輯模式，杜杜龍 2026-11-23）：在這張卡裡新增教材（連結、檔案、YouTube 播放清單）。
  { key: "material", label: "新增本卡教材", icon: "add-circle-outline" },
  // 中心頁才有（杜杜龍 2026-11-21）：有權限的人在相簿、課程、清單任何一個分頁都能直接上傳照片與短片（成為封面輪播與相簿）。
  { key: "photos", label: "上傳EDM", icon: "images-outline" },
  // 中心頁才有（杜杜龍 2026-12-09）：活動相片＝中心「相簿」分頁（中心封面照片），只收照片。
  { key: "activity", label: "活動相片", sub: "不支援影片", icon: "camera-outline" },
  // 相簿頁的系列／課程／區塊資料夾（杜杜龍 2026-12-09：上傳一律走右下角＋）：上傳照片到目前這個資料夾。
  { key: "upload", label: "上傳照片或影片", icon: "cloud-upload-outline" },
  // 系列頁、教材卡頁（杜杜龍 2026-12-09）：上傳封面輪播照片（原本在「封面輪播相簿」面板裡的長條按鈕）。
  { key: "cover", label: "上傳封面照片", icon: "image-outline" },
  // 相簿首頁、食譜區（杜杜龍 2026-12-09）：所有會員都能投稿食譜（管理者直接發佈）。
  { key: "recipe", label: "新增食譜", icon: "restaurant-outline" },
  // Line儲存櫃（杜杜龍 2026-12-11）：儲存櫃的主人與共同協作者，在目前打開的資料夾裡上傳、存連結、新增資料夾。
  { key: "lockerUpload", label: "上傳照片、影片或檔案", icon: "cloud-upload-outline" },
  { key: "lockerLink", label: "新增連結", icon: "link-outline" },
  { key: "lockerFolder", label: "新增資料夾", icon: "folder-open-outline" },
  // 設定 › 人名簿（杜杜龍 2026-12-16）：新增一個人到中央人名簿（不用先有課程）。
  { key: "person", label: "新增人物", icon: "person-add-outline" },
  // 中心頁才有（杜杜龍 2026-11-21）：有權限的人直接上傳這個中心的月課表。
  { key: "schedule", label: "上傳課表", icon: "calendar-outline" },
  // 新增公告（杜杜龍 2026-11-21）：中心頁＝該中心；其他頁面由超級管理員選「目前的系列／中心」或「首頁公告」。
  { key: "announce", label: "新增公告", icon: "megaphone-outline" },
];

/**
 * 全部課程右下角的「＋新增教材」（杜杜龍 2026-11-16）：按一下往上展開兩個選項——「新增課程」與「新增清單（影片／檔案）」；
 * 點選項、點背景或再按一次按鈕都會收起。選項是大膠囊（高 52），單手拇指就按得到。
 * 按鈕本身只有「＋」符號、不放文字（杜杜龍 2026-12-05），展開時變「✕」；直徑 60 的深綠圓鈕。
 */
/** 依使用模式設定檔（lib/app-mode.tsx）決定顯不顯示；至尊模式（杜杜龍 2026-11-24）不顯示管理用的「＋新增」鈕。 */
export function AddMaterialFab(props: { onPick: (k: AddKind) => void; /** 要顯示哪些選項（預設只有新增教材卡；中心頁有權限時加上 schedule）。 */ kinds?: AddKind[] }) {
  return !useFeature("addButton") ? null : <AddMaterialFabInner {...props} />;
}

function AddMaterialFabInner({ onPick, kinds = ["course"] }: { onPick: (k: AddKind) => void; /** 要顯示哪些選項（預設只有新增教材卡；中心頁有權限時加上 schedule）。 */ kinds?: AddKind[] }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;
  // 登記自己（lib/fab-registry）：全站「回到頁首」鈕看到有＋就疊在它上面（杜杜龍 2026-12-10）。
  const wrapRef = useRef<ElementRef<typeof View>>(null);
  useRegisterFab(wrapRef);
  // 杜杜龍 2026-12-13 永久：「回到頁首／往下」鈕組固定在右下角，＋往上移到它的正上方（同一條中線）；這一頁沒有那組鈕＝＋留在右下角。全站一致。
  const floatsVer = useFloatVersion();
  const [pos, setPos] = useState<{ right: number; bottom: number }>({ right: FLOAT_INSET, bottom: FLOAT_INSET });
  useLayoutEffect(() => {
    const place = () => {
      const f = visibleFloat();
      if (f == null) return setPos({ right: FLOAT_INSET, bottom: FLOAT_INSET });
      if (typeof f === "number") return setPos({ right: FLOAT_INSET, bottom: FLOAT_INSET + f * FLOAT_SIZE + (f - 1) * FLOAT_GAP + FLOAT_GAP });
      // 網頁：量浮動鈕組實際的位置，＋放在它正上方、中線對齊。
      const box = (wrapRef.current as unknown as HTMLElement | null)?.parentElement?.getBoundingClientRect();
      if (!box) return;
      const mid = (f.left + f.right) / 2;
      setPos({ right: Math.round(box.right - mid - FLOAT_SIZE / 2), bottom: Math.round(box.bottom - f.top + FLOAT_GAP) });
    };
    place();
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [floatsVer]);
  useEffect(() => {
    Animated.timing(anim, { toValue: open ? 1 : 0, duration: 160, useNativeDriver: Platform.OS !== "web" }).start();
  }, [open, anim]);
  const pick = (k: AddKind) => {
    setOpen(false);
    onPick(k);
  };
  return (
    <>
      {open ? <Pressable accessibilityRole="button" accessibilityLabel="收起新增選單" onPress={() => setOpen(false)} style={[StyleSheet.absoluteFill, styles.scrim]} /> : null}
      <View ref={wrapRef} pointerEvents="box-none" style={[styles.wrap, pos]}>
        {open ? (
          <Animated.View style={[styles.menu, { opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }]}>
            {OPTIONS.filter((o) => kinds.includes(o.key)).map((o) => (
              <Pressable key={o.key} accessibilityRole="button" accessibilityLabel={`${o.label}${o.sub ?? ""}`} onPress={() => pick(o.key)} style={({ pressed }) => [styles.option, { backgroundColor: c.surface, borderColor: c.border }, pressed && { opacity: 0.8 }]}>
                <Ionicons name={o.icon} size={24} color={c.accent} />
                <View>
                  <AppText variant="headline">{o.label}</AppText>
                  {o.sub ? (
                    <AppText variant="caption" tone="muted" style={{ fontSize: 10, lineHeight: 12 }}>
                      {o.sub}
                    </AppText>
                  ) : null}
                </View>
              </Pressable>
            ))}
          </Animated.View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={open ? "收起新增選單" : kinds.length === 1 && kinds[0] !== "material" && kinds[0] !== "course" ? OPTIONS.find((o) => o.key === kinds[0])!.label : "新增教材"}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((v) => !v)}
          style={[styles.fab, { backgroundColor: c.accent }]}
        >
          <Ionicons name={open ? "close" : "add"} size={30} color={c.textOnAccent} />
        </Pressable>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  scrim: { ...dimStyle, zIndex: 20 },
  wrap: { position: "absolute", right: FLOAT_INSET, bottom: FLOAT_INSET, alignItems: "flex-end", gap: space.sm, zIndex: 21 },
  menu: { alignItems: "flex-end", gap: space.sm },
  option: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 52, paddingHorizontal: space.lg, borderRadius: radius.pill, borderWidth: 1, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  // 杜杜龍 2026-12-16：縮小成和「回到頁首／往下」鈕一樣大（FLOAT_SIZE），中線對齊。
  fab: { width: FLOAT_SIZE, height: FLOAT_SIZE, alignItems: "center", justifyContent: "center", borderRadius: FLOAT_SIZE / 2, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6 },
});
