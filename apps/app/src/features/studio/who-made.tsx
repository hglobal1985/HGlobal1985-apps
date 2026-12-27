/** 「這是誰辦的？」：選了就決定放在找課的哪一區。新增清單、新增系列、編輯課程、系列設定、全部內容都用這一塊。 */
import { View } from "react-native";
import { SheetRow } from "@kit/ui";
import type { CourseHead } from "@shared/gate.ts";
import { HEAD_WHO } from "@shared/where.ts";

export function WhoMade({ value, list = ["courses", "amway", "brands"], onChange, disabled }: { value: CourseHead | null; list?: readonly CourseHead[]; onChange: (head: CourseHead) => void; disabled?: boolean }) {
  return (
    <View>
      {list.map((k) => (
        <SheetRow key={k} title={HEAD_WHO[k].label} subtitle={HEAD_WHO[k].sub} selected={k === value} disabled={disabled} onPress={() => onChange(k)} />
      ))}
    </View>
  );
}
