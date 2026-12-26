/** 檔案規則：一個檔案最大多少、照片存進來壓成什麼樣子、檔案「⋯」選單的順序。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { FormBlock, SegmentTabs, SortList, Stepper, Text } from "@kit/ui";
import { LOCKER_MENU, LOCKER_MENU_TEXT } from "@shared/locker.ts";
import type { LockerSettings } from "@shared/settings/talk.ts";
import { Cols } from "../setting/cols.tsx";

const FORMAT = [
  { key: "avif", label: "AVIF", say: "最省空間，畫質 55～65 就很清楚。有些舊手機、舊軟體打不開：常有人要把照片存回手機的話，改用 JPEG。" },
  { key: "webp", label: "WebP", say: "比 AVIF 大一點，畫質建議 75～85。" },
  { key: "jpeg", label: "JPEG", say: "最大，什麼舊電腦都打得開，畫質建議 80～90。" },
] as const;
export default function Rules({ v, set }: { v: LockerSettings; set: (x: Partial<LockerSettings>) => void }) {
  const { sz } = useTheme();
  const photo = (x: Partial<LockerSettings["photo"]>) => set({ photo: { ...v.photo, ...x } });
  const name = (k: string) => LOCKER_MENU_TEXT[k as (typeof LOCKER_MENU)[number]] ?? k;
  return (
    <Cols
      left={
        <>
          <FormBlock title="一個檔案最大">
            <Stepper label="超過就不收，會說明原因" value={v.fileMaxMb} min={50} max={4096} step={50} say={(n) => (n >= 1024 ? `${Math.round((n / 1024) * 10) / 10} GB` : `${n} MB`)} onChange={(fileMaxMb) => set({ fileMaxMb })} />
          </FormBlock>
          <FormBlock title="照片存進來時" hint="只影響之後放進來的照片，已經放好的不會變。">
            <SegmentTabs options={FORMAT} value={v.photo.format} onChange={(format) => photo({ format })} />
            <Text variant="callout" tone="muted">
              {FORMAT.find((f) => f.key === v.photo.format)!.say}
            </Text>
            <Stepper label="畫質" hint="越大越清楚，檔案也越大" value={v.photo.quality} min={30} max={95} step={5} onChange={(quality) => photo({ quality })} />
            <Stepper label="長邊最多" hint="比它小的照片不會被放大" value={v.photo.maxSide} min={1280} max={8192} step={256} unit="像素" onChange={(maxSide) => photo({ maxSide })} />
          </FormBlock>
        </>
      }
      right={
        <FormBlock title="檔案「⋯」選單的順序" hint="第一個是最大顆的按鈕，接下來五個是圓形圖示，其他的在下面。每一個人看到的順序都一樣。">
          <SortList
            items={v.menu}
            keyOf={(k) => k}
            label={name}
            onChange={(menu) => set({ menu })}
            render={(k, i) => (
              <View style={{ minHeight: sz(44), justifyContent: "center" }}>
                <Text bold={i < 6}>{`${i + 1}. ${name(k)}`}</Text>
              </View>
            )}
          />
        </FormBlock>
      }
    />
  );
}
