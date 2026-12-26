/** 從檔案庫挑一個檔案：打字找，點一下就選好。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useMore, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, EmptyState, ErrorView, Field, LoadingRow, SheetRow, SkeletonRows, Button, useSheetDismiss } from "@kit/ui";
import type { DepotFile, DepotFiles } from "@shared/depot.ts";
import { fileKind } from "@shared/links.ts";
import { sizeText } from "@shared/text.ts";
import { fileIcon } from "./pics.ts";

type Props = { onPick: (f: DepotFile) => void; onClose: () => void };
export default function DepotSheet({ onPick, onClose }: Props) {
  return (
    <BottomSheet title="從檔案庫挑" tall onClose={onClose}>
      <Body onPick={onPick} />
    </BottomSheet>
  );
}
function Body({ onPick }: Pick<Props, "onPick">) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const { items, more, loadingMore, loading, fail, reload } = useMore<DepotFile, DepotFiles>(withQuery("/depot/files", { q: q || undefined }), { fresh: 60 });
  return (
    <View style={{ gap: sp(8) }}>
      <Field kind="search" label="找檔案" value={text} onChange={setText} placeholder="檔名、課名、分享人" clearable />
      {fail && !items.length ? <ErrorView fail={fail} onRetry={reload} /> : loading ? <SkeletonRows /> : !items.length ? <EmptyState icon="ph-folder-open-fill" title={q ? "找不到" : "檔案庫還沒有檔案"} body={q ? "換個字試試。" : "先到「檔案下載」上傳。"} /> : null}
      <View>
        {items.map((f) => (
          <SheetRow
            key={f.id}
            icon={fileIcon(f.kind)[0]}
            title={f.name}
            subtitle={[fileKind(f.kind).label, sizeText(f.size), f.lesson?.course ?? ""].filter(Boolean).join("・")}
            why={f.lock?.text}
            disabled={!!f.lock}
            onPress={() => close(() => onPick(f))}
          />
        ))}
      </View>
      {loadingMore ? <LoadingRow /> : more ? <Button variant="ghost" label="看更多" onPress={more} /> : null}
    </View>
  );
}
