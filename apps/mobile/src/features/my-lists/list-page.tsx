import { FOUNDER_TITLE, FounderPill } from "@/features/member-header";
import { SelfInfoCard } from "@/features/me/self-info-card";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import type { Member } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, EmptyState } from "@/ui";
import { ListItemRow, type ListItem } from "./item-row";
import { ListCover, type ListCoverMode } from "./list-cover";

export type ListPageCover = { coverMode: ListCoverMode; coverUrl: string | null; coverBgUrl: string | null; coverColor: string | null; coverText: string | null };

/**
 * 清單頁的本體（杜杜龍 2026-12-09：清單主人看到的＝分享出去訪客看到的，所以主人頁 `app/my-list/[id].tsx` 與公開頁 `public-list.tsx` 共用這一份）：
 * ① 最上方「我的個人資訊卡」（主人可在編輯模式勾選要不要顯示；和「我」頁同一個 MemberHeader）；② 清單封面大圖；
 * ③ 標題（大字）＋副標題；④ 內容列（全站縮圖模組 RowThumb）。編輯模式由呼叫端傳 `edit`：標題、副標題點一下原地改。
 */
export function ListPageBody({ member, jobTitle, founder, cover, title, subtitle, items, edit, top, itemActions, onOpenItem, footer }: {
  member: Member | null;
  /** 資訊卡上的職稱（公開清單＝清單主人的；不給＝主人自己看，自動讀本人的）。 */
  jobTitle?: string | null;
  /** 清單主人是寰宇創辦人：資訊卡下方顯示金黃色膠囊。 */
  founder?: boolean;
  cover: ListPageCover;
  title: string;
  subtitle: string;
  items: ListItem[];
  /** 編輯模式：標題、副標題變成點一下就能改的文字。 */
  edit?: { title: InlineEdit; subtitle: InlineEdit };
  /** 封面上方（資訊卡下方）額外放的東西，例如編輯工具列。 */
  top?: ReactNode;
  itemActions?: (it: ListItem) => ReactNode;
  onOpenItem?: (it: ListItem) => void;
  footer?: ReactNode;
}) {
  const { c } = useTheme();
  return (
    <>
      {member ? <SelfInfoCard member={member} jobTitle={jobTitle} /> : null}
      {member && (founder || member.titles?.includes(FOUNDER_TITLE)) ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}><FounderPill /></View> : null}
      {top}
      <ListCover mode={cover.coverMode} imageUrl={cover.coverUrl} bgUrl={cover.coverBgUrl} color={cover.coverColor} title={title} text={cover.coverText} height={190} />
      <View style={{ gap: 4 }}>
        {edit ? <InlineText {...edit.title} variant="title" placeholder="清單名稱" /> : <AppText variant="title">{title}</AppText>}
        {edit ? <InlineText {...edit.subtitle} variant="callout" placeholder="點這裡加上副標題（可留空）" /> : subtitle ? <AppText variant="callout" tone="muted">{subtitle}</AppText> : null}
      </View>
      {items.length === 0 ? (
        <EmptyState icon="list-outline" title="這份清單還沒有內容" />
      ) : (
        <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }}>
          {items.map((it) => (
            <ListItemRow key={it.id} item={it} actions={itemActions?.(it)} onOpen={onOpenItem} />
          ))}
        </View>
      )}
      {footer}
    </>
  );
}

/** 原地編輯的一行字：draft 不是 null＝正在改（還沒存）。 */
export type InlineEdit = { value: string; draft: string | null; onDraft: (v: string | null) => void; onSave: () => void; maxLength: number };

function InlineText({ value, draft, onDraft, onSave, maxLength, variant, placeholder }: InlineEdit & { variant: "title" | "callout"; placeholder: string }) {
  const { c } = useTheme();
  const [h, setH] = useState(0);
  const big = variant === "title";
  if (draft === null)
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`修改${big ? "標題" : "副標題"}`} onPress={() => onDraft(value)} style={[styles.tap, { borderColor: c.accent }]}>
        <AppText variant={variant} tone={value ? undefined : "muted"} style={{ flex: 1 }}>
          {value || placeholder}
        </AppText>
        <Ionicons name="create-outline" size={big ? 22 : 18} color={c.accent} />
      </Pressable>
    );
  return (
    <View style={[styles.tap, { borderColor: c.accent, borderStyle: "solid", backgroundColor: c.surface }]}>
      <TextInput
        autoFocus
        value={draft}
        onChangeText={(v) => onDraft(v.slice(0, maxLength))}
        onBlur={onSave}
        onSubmitEditing={onSave}
        blurOnSubmit
        multiline
        placeholder={placeholder}
        placeholderTextColor={c.textMuted}
        accessibilityLabel={big ? "清單標題" : "清單副標題"}
        onContentSizeChange={(e) => setH(e.nativeEvent.contentSize.height)}
        style={{ flex: 1, color: c.text, fontSize: big ? 22 : 16, fontWeight: big ? "800" : "400", minHeight: Math.max(big ? 32 : 24, h), padding: 0, outlineStyle: "none" } as object}
      />
      <AppText variant="caption" tone="muted">
        {draft.length}/{maxLength}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  tap: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 44, paddingHorizontal: space.sm, paddingVertical: 6, borderWidth: 2, borderStyle: "dashed", borderRadius: radius.md },
});
