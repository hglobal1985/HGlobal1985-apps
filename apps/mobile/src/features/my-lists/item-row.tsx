import { router } from "expo-router";
import type { ReactNode } from "react";
import { View } from "react-native";
import { CompactRow, MetaLine } from "@/features/courses/compact-row";
import { useTheme } from "@/theme/theme";
import { AppText } from "@/ui";
import { RowThumb } from "@/ui/row-thumb";
import { itemHref } from "./links";
import type { ListKind } from "./store";

export type ListItem = { id: string; kind: ListKind; ref: string; ref2: string; note: string; title: string; subtitle: string; coverUrl: string | null; missing: boolean };
const KIND_LABEL: Record<ListKind, string> = { course: "課程", lesson: "教材", series: "系列", center: "中心", recipe: "食譜", person: "上台者", locker: "儲存櫃" };

/**
 * 清單項目一列：用全站清單列模組 `CompactRow`（縮圖、單行標題、第二行類型＋說明，列高緊密，沒有外框），
 * 備註顯示在下面一行；內容已下架時淡化並標「已下架」（仍留在清單裡，點了不會壞）。我的清單頁與公開清單頁共用。
 */
export function ListItemRow({ item, children, actions, onOpen }: { item: ListItem; children?: ReactNode; actions?: ReactNode; onOpen?: (item: ListItem) => void }) {
  const { c } = useTheme();
  const text = `${KIND_LABEL[item.kind]}${item.subtitle ? `・${item.subtitle}` : ""}${item.missing ? "・已下架" : ""}`;
  return (
    <View>
      <CompactRow
        label={item.title}
        faded={item.missing}
        onPress={item.missing ? undefined : () => (onOpen?.(item), router.push(itemHref(item) as never))}
        // 縮圖一律用全站清單列縮圖模組 RowThumb（16:9、寬 96；杜杜龍 2026-12-09：清單的縮圖格式要和全站一致）。
        leading={<RowThumb url={item.coverUrl} courseId={item.ref} />}
        title={item.title}
        actions={actions}
        meta={
          <>
            <MetaLine text={text} />
            {item.note ? (
              <AppText variant="callout" numberOfLines={1} style={{ color: c.accentText, lineHeight: 18 }}>
                📝 {item.note}
              </AppText>
            ) : null}
          </>
        }
      />
      {children}
    </View>
  );
}

