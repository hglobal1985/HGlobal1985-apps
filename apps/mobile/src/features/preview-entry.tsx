import { Platform, View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi } from "@/state/session";
import type { Member } from "@/api/client";
import { Card, ListRow, Section } from "@/ui";

type Live = { preview?: { changes?: string[] } | null };
type Info = { preview: { id: string; at: string } | null };

/**
 * 設定頁最上面的「預覽版」入口（杜杜龍 2026-12-13：只有杜杜龍看得到）。
 * 只給超級管理員（和「預覽版與功能開關」頁同一個權限 admin/feature-flags，權限總表是鎖住的，不能分配給別人）；只在網頁版顯示（預覽版只有網頁有）。
 * 正在看正式版：一按進入預覽版（/preview）；正在看預覽版：一按回到正式版（/preview/off）。
 * 目前沒有預覽版時保持顯示、變灰色不能按，小字寫「目前沒有預覽版」（不能用的功能保持顯示的規則）。
 */
export function PreviewEntry({ member }: { member: Member | null }) {
  const can = Platform.OS === "web" && canUseSuperPage(member, "admin/feature-flags");
  const live = useApi<Live>(can ? "/version" : null);
  const info = useApi<Info>(can ? "/admin/preview-info" : null);
  if (!can) return null;
  const inPreview = !!live.data?.preview;
  const n = live.data?.preview?.changes?.length ?? 0;
  const has = inPreview || !!info.data?.preview;
  const go = (path: string) => globalThis.location?.assign(path);
  return (
    <Section title="預覽版（只有你看得到）">
      <Card style={{ paddingVertical: 0 }}>
        {inPreview ? (
          <ListRow icon="exit-outline" title="回到正式版" subtitle={`你現在正在看預覽版${n ? `（${n} 項修改）` : ""}；按一下回到一般使用者看到的畫面`} onPress={() => go("/preview/off")} />
        ) : (
          <View style={{ opacity: has ? 1 : 0.45 }}>
            <ListRow
              icon="flask-outline"
              title="進入預覽版"
              subtitle={has ? "看還沒上線的新畫面（資料和正式站共用）" : info.loading ? "讀取中…" : "目前沒有預覽版"}
              onPress={has ? () => go("/preview") : undefined}
            />
          </View>
        )}
      </Card>
    </Section>
  );
}
