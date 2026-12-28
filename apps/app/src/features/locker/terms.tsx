/** 雲端檔案的使用規則。規則有變：改這裡，並把 @shared/locker.ts 的 LOCKER_TERMS 加 1，會員打開時會看到「使用規則有更新」。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Fold, type IconName, Text } from "@kit/ui";
import { gbText, type LockerOptions } from "@shared/locker.ts";

type Term = { icon: IconName; title: string; points: string[] };
const terms = (o: LockerOptions | undefined, minRank: string): Term[] => [
  { icon: "infinite", title: "檔案永久保存，永遠不會過期", points: ["LINE 聊天室的照片、影片、檔案，放久了會過期打不開。", "存進來的永遠都在，隨時找得到。", "重要的資料，現在就存進來。"] },
  { icon: "cloud-outline", title: "誰能用、容量多少", points: [`「${minRank || "3%"}」以上自動擁有。`, ...(o?.tiers ?? []).map((t) => `${t.name}：${gbText(t.gb)}`), "年資等級越高，容量越大。", "滿了請先整理；有特別需要可以請管理員調整。"] },
  { icon: "eye-outline", title: "每個檔案自己設定誰看得到", points: ["公開：所有人，沒登入也看得到。", "有連結的人：拿到連結就看得到。", "我的團隊：我的上線和下線。", "寰宇白金以上、相同中心、相同會後會小組，或自己指定。", "私密：只有自己。"] },
  { icon: "ph-bookmark-simple-bold", title: "收藏，不會改變誰看得到", points: ["檔案收藏進清單再分享出去，看不看得到還是照檔案自己的設定。", "想讓每個人都看得到，把檔案改成「公開」或「有連結的人」。"] },
];
export function TermsList({ o, minRank }: { o: LockerOptions | undefined; minRank: string }) {
  const { sp } = useTheme();
  return (
    <View>
      {terms(o, minRank).map((t) => (
        <Fold key={t.title} title={t.title} icon={t.icon}>
          <View style={{ gap: sp(4), paddingBottom: sp(8) }}>
            {t.points.map((p) => (
              <Text key={p}>{`・${p}`}</Text>
            ))}
          </View>
        </Fold>
      ))}
    </View>
  );
}
export function TermsSheet({ o, minRank, onClose }: { o: LockerOptions | undefined; minRank: string; onClose: () => void }) {
  return (
    <BottomSheet title="使用規則" subtitle="點標題看內容" closeLabel="知道了" onClose={onClose}>
      <TermsList o={o} minRank={minRank} />
    </BottomSheet>
  );
}
