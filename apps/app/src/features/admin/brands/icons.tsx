/** 附件圖示：教材的檔案和連結，看網址或檔名顯示哪一種圖示。規則寫在 packages/shared/src/links.ts，這裡只是列出來。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Card, CardGrid, Icon, Text } from "@kit/ui";
import { FILE_KINDS, type FileKind, howKind } from "@shared/links.ts";
import { fileIcon } from "../../studio/pics.ts";

const KINDS = (Object.keys(FILE_KINDS) as FileKind[]).filter((k) => k !== "file");
export function Icons() {
  const { c, sp, sz, tint } = useTheme();
  return (
    <>
      <Text tone="muted">貼上網址、上傳檔案時自動判斷，不用自己選。認不出來的網址算「網頁」。</Text>
      <CardGrid min={280} max={3} gap={10}>
        {KINDS.map((k) => {
          const [icon, color] = fileIcon(k);
          return (
            <Card key={k}>
              <View style={{ flexDirection: "row", gap: sp(12) }}>
                <View style={{ width: sz(44), height: sz(44), borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceMuted }}>
                  <Icon name={icon} size={24} color={tint(color)} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: sp(2) }}>
                  <Text bold>{FILE_KINDS[k].label}</Text>
                  {howKind(k).map((line) => (
                    <Text key={line} variant="caption" tone="muted">
                      ・{line}
                    </Text>
                  ))}
                  {k === "amway_learn" ? (
                    <Text variant="caption" bold tone="warning">
                      這一種的教材一律算短片
                    </Text>
                  ) : null}
                </View>
              </View>
            </Card>
          );
        })}
      </CardGrid>
    </>
  );
}
