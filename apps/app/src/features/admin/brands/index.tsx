/** 品牌（標誌、底色、封面照片）和附件圖示。品牌的順序在「課程卡的標記和順序」排。 */
import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useLayout, useTheme } from "@kit/theme";
import { Button, Card, CardGrid, EditSheet, ErrorView, Field, flashText, lazyPart, ListRow, SegmentTabs, SkeletonRows, Text } from "@kit/ui";
import type { BrandEdit } from "@shared/studio-api.ts";
import { AdminScreen } from "../screen.tsx";
import { Icons } from "./icons.tsx";
import { LogoBox } from "./logo-box.tsx";

const BrandSheet = lazyPart(() => import("./brand-sheet"));
export const BRANDS = "/studio/brands";
export default function BrandsPage() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { large } = useLayout();
  const { sp } = useTheme();
  const { data, fail, reload } = useApi<{ items: BrandEdit[] }>(BRANDS, { fresh: 0 });
  const [tab, setTab] = useStay<"brands" | "icons">("tab", "brands");
  const [open, setOpen] = useState<string | null>(id ?? null);
  const [add, setAdd] = useState(false);
  const one = data?.items.find((x) => x.id === open);
  return (
    <AdminScreen code="brands" onRefresh={reload}>
      <SegmentTabs options={[{ key: "brands", label: "品牌", count: data?.items.length }, { key: "icons", label: "附件圖示" }]} value={tab} onChange={setTab} />
      {tab === "icons" ? (
        <Icons />
      ) : !data ? (
        fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows picture />
      ) : (
        <>
          <Button fullWidth={!large} icon="add" label="新增品牌" onPress={() => setAdd(true)} />
          <CardGrid min={150} max={5} gap={12}>
            {data.items.map((x) => (
              <Card key={x.id} onPress={() => setOpen(x.id)} label={`編輯「${x.doc.name}」`}>
                <LogoBox doc={x.doc} w={200} />
                <View style={{ gap: sp(2) }}>
                  <Text bold lines={2}>
                    {x.doc.name}
                  </Text>
                  <Text variant="caption" tone="muted">
                    {[`${x.lessons} 支教材`, x.doc.logo ? "" : "還沒有標誌"].filter(Boolean).join("・")}
                  </Text>
                </View>
              </Card>
            ))}
          </CardGrid>
          <ListRow icon="ph-arrows-down-up" title="調整品牌的順序" subtitle="找課頁「安麗品牌館」照這個順序排" href="/admin/cards" />
        </>
      )}
      {one ? <BrandSheet key={one.id} x={one} onClose={() => setOpen(null)} /> : null}
      {add ? <AddSheet onClose={() => setAdd(false)} onDone={setOpen} /> : null}
    </AdminScreen>
  );
}
function AddSheet({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const [name, setName] = useState("");
  const save = async () => {
    try {
      const { id } = await api<{ id: string }>("POST", BRANDS, { name: name.trim() });
      await refresh(BRANDS, "/studio/options", "/admin/cards");
      onDone(id);
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    }
  };
  return (
    <EditSheet title="新增品牌" subtitle="會自動做好一張品牌卡，裡面有新品特惠、產品示範等六個區塊" dirty={!!name.trim()} saveLabel="建立" onSave={save} onClose={onClose}>
      <Field label="品牌名稱" value={name} onChange={setName} max={40} autoFocus placeholder="例如：雅姿 Artistry" />
    </EditSheet>
  );
}
