import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { type CoverMediaItem } from "@/api/client";
import { AlbumThemed, useAlbumInk } from "@/features/courses/album-ink";
import { AlbumSearchBar } from "@/features/courses/album-search";
import { EdmLightbox, lightboxItem } from "@/features/courses/edm-viewer";
import { AddMaterialFab } from "@/features/course-edit/add-material-fab";
import { RecipeZone } from "@/features/courses/lightbox-parts";
import { useFeature } from "@/lib/app-mode";
import { requestNewRecipe } from "@/lib/album-memory";
import { RECIPE_ZONE_NAME } from "@/lib/album-open";
import { InlinePage } from "@/lib/inline-page";
import { leavePage } from "@/lib/nav-trail";
import { usePageBack } from "@/lib/page-back";
import { trackUsage } from "@/lib/usage";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { FLASH_ICON, showFlash } from "@/ui/flash-notice";
import { HeaderSlotScreen } from "@/ui/header-slot";

/**
 * 「皇后鍋食譜」獨立專區（杜杜龍 2026-12-20：食譜搬出相簿、自己一個專區）：網址 /recipes，課程首頁有自己的色帶入口。
 * 內容沿用原本的食譜列表（`RecipeZone`：分類標籤、卡片、單道食譜、編輯、分類管理）；搜尋列＋右邊上傳時間排序；
 * 右下角綠色＋「新增食譜」（登入會員才有）；至尊模式沒有＋，RecipeZone 自己保留「新增食譜」鈕。
 */
export function RecipesHome() {
  const { c } = useTheme();
  const { member } = useSession();
  const hasFab = useFeature("addButton");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"asc" | "desc" | null>(null);
  const [photos, setPhotos] = useState<{ title: string; items: CoverMediaItem[]; index: number } | null>(null);
  const leave = () => leavePage("/courses", { hard: true });
  usePageBack(() => (leave(), true), 1); // 單道食譜開著時，RecipeZone 自己的返回（第 3 層）先處理
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <InlinePage>
        <HeaderSlotScreen title={RECIPE_ZONE_NAME} backTo="/courses" />
        <AlbumThemed>
          <Body q={q} setQ={setQ} sort={sort} setSort={setSort} onOpenPhotos={(title, items, index) => setPhotos({ title, items, index })} />
        </AlbumThemed>
        {hasFab && member ? <AddMaterialFab kinds={["recipe"]} onPick={() => requestNewRecipe()} /> : null}
        {photos ? <EdmLightbox uri={photos.items[photos.index]?.url ?? ""} title={photos.title} items={photos.items.map((x) => lightboxItem(x, photos.title))} index={photos.index} onClose={() => setPhotos(null)} /> : null}
      </InlinePage>
    </View>
  );
}

function Body({ q, setQ, sort, setSort, onOpenPhotos }: { q: string; setQ: (v: string) => void; sort: "asc" | "desc" | null; setSort: (v: "asc" | "desc") => void; onOpenPhotos: (title: string, items: CoverMediaItem[], index: number) => void }) {
  const ink = useAlbumInk();
  const sortBtn = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`上傳時間排序${sort ? (sort === "desc" ? "，目前新到舊" : "，目前舊到新") : ""}`}
      onPress={() => {
        const dir = sort === "desc" ? "asc" : "desc";
        setSort(dir);
        trackUsage("album_sort", "上傳時間");
        showFlash({ icon: <Ionicons name="time-outline" size={FLASH_ICON - 3} color="#2E7D32" />, title: "上傳時間排序", body: dir === "desc" ? "新到舊" : "舊到新" });
      }}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: sort ? "#2e7d32" : ink.soft }}
    >
      <Ionicons name="time-outline" size={19} color={sort ? "#fff" : ink.icon} />
      {sort ? <Ionicons name={sort === "desc" ? "arrow-down" : "arrow-up"} size={11} color="#fff" style={{ position: "absolute", right: 6, bottom: 6 }} /> : null}
    </Pressable>
  );
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: ink.bg }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
        <AlbumSearchBar dark noTag q={q} setQ={setQ} right={sortBtn} placeholder="搜尋食譜的名稱、食材" />
      </View>
      <RecipeZone q={q} sortDir={sort} onOpenPhotos={onOpenPhotos} />
    </View>
  );
}
