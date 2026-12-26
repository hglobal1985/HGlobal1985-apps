/** 「上下架」：課程上架、下架、封存；影片和檔案從課程裡拿掉（舊版本裡還在，可以放回來）。按了就做。 */
import { View } from "react-native";
import { BottomSheet, LoadingRow, SheetRow, useSheetDismiss } from "@kit/ui";
import type { LibDo, LibLook } from "@shared/library.ts";
import { sayLook, type SheetProps, useLook } from "./look.ts";

export default function StateSheet({ ids, onDo, onClose }: SheetProps) {
  const look = useLook(ids);
  return (
    <BottomSheet title="上下架" subtitle={sayLook(look)} onClose={onClose}>
      {look ? <Rows look={look} onDo={onDo} /> : <LoadingRow />}
    </BottomSheet>
  );
}
function Rows({ look, onDo }: { look: LibLook; onDo: SheetProps["onDo"] }) {
  const close = useSheetDismiss();
  const run = (what: LibDo, say: string) => close(() => onDo([what], say));
  const why = look.courses ? undefined : "沒有勾到課程；影片、相簿跟著它那一門課";
  return (
    <View>
      <SheetRow icon="ph-upload-simple-bold" title="上架" subtitle="照「誰能看」開放" why={why} onPress={() => run({ do: "state", state: "published" }, "已上架")} />
      <SheetRow icon="ph-download-simple-bold" title="下架" subtitle="網站上看不到，編輯的人還看得到，隨時可以再上架" why={why} onPress={() => run({ do: "state", state: "draft" }, "已下架")} />
      <SheetRow icon="ph-archive-bold" title="封存" subtitle="不再開放；報過名、看過的人照常看，名單和紀錄都留著" why={why} onPress={() => run({ do: "state", state: "archived" }, "已封存")} />
      <SheetRow icon="ph-trash-bold" danger title={look.lessons ? `拿掉這 ${look.lessons} 支影片或檔案` : "拿掉影片或檔案"} subtitle="從課程裡拿掉；那一門課的「舊版本」裡還在，可以換回來" why={look.lessons ? undefined : "沒有勾到影片或檔案"} onPress={() => run({ do: "drop" }, "已拿掉")} />
    </View>
  );
}
