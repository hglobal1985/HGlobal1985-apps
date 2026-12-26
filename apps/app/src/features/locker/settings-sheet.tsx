/** 雲端檔案的設定：縮圖大小、容量、新檔案預設誰看得到、回收桶、LINE 綁定、使用規則。人人都打得開，只有主人改得動。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, FormBlock, SegmentTabs, SheetRow, SkeletonRows, Text } from "@kit/ui";
import { type DefaultFor, type LevelChoice, levelText, type LockerInfo, type LockerMine, type LockerOptions } from "@shared/locker.ts";
import { MINE, setDefault } from "./acts.ts";
import { BinSheet } from "./bin-sheet.tsx";
import { LevelSheet } from "./level-sheet.tsx";
import { Forever, QuotaFolds, QuotaRing } from "./quota.tsx";
import { TermsList } from "./terms.tsx";
import { TidySheet } from "./tidy-sheet.tsx";
import { useUnbind } from "./unbind.ts";

const SIZES = ["一張", "大", "一般", "小", "最小"];
const FOR: Record<DefaultFor, { title: string; icon: "chatbubble-ellipses-outline" | "cloud-upload-outline"; none: string }> = {
  line: { title: "LINE 傳來的", icon: "chatbubble-ellipses-outline", none: "公開" },
  upload: { title: "在這裡上傳的", icon: "cloud-upload-outline", none: "每次都問我" },
};
export function SettingsSheet({ info, zoom, onZoom, onClose }: { info: LockerInfo; zoom: number; onZoom: (n: number) => void; onClose: () => void }) {
  const { sp } = useTheme();
  const { data: o } = useApi<LockerOptions>("/locker/options", { fresh: 600 });
  const { data: mine } = useApi<LockerMine>(info.mine ? MINE : null, { fresh: 60 });
  const [pick, setPick] = useState<DefaultFor | null>(null);
  const [bin, setBin] = useState(false);
  const [tidy, setTidy] = useState(false);
  const unbind = useUnbind();
  const why = info.mine ? undefined : "只有主人可以設定";
  const stuck = why ?? (info.fixed ? "寰宇創辦人的檔案固定「寰宇白金以上」" : undefined);
  const bound = why ?? (!mine ? "讀取中，請再按一次" : mine.line.locked ? "寰宇創辦人的 LINE 綁定永久不可以改" : mine.line.bound ? undefined : "目前沒有綁定 LINE");
  const now = (k: DefaultFor): LevelChoice | undefined => info.defaults?.[k];
  const say = (k: DefaultFor) => (info.fixed ? levelText(info.fixed).title : now(k) ? levelText(now(k)!.level).title : FOR[k].none);
  return (
    <BottomSheet title="設定" tall onClose={onClose}>
      <View style={{ gap: sp(18) }}>
        {info.edit ? (
          <View style={{ gap: sp(12) }}>
            <Forever />
            <QuotaRing info={info} />
          </View>
        ) : null}
        <FormBlock title="縮圖大小">
          <SegmentTabs options={SIZES.map((label, i) => ({ key: String(i), label }))} value={String(zoom)} onChange={(k) => onZoom(Number(k))} perRow={5} />
          <Text variant="caption" tone="muted">
            也可以用兩根手指在縮圖上打開或捏起來。
          </Text>
        </FormBlock>
        <FormBlock title="新檔案預設誰看得到">
          {(Object.keys(FOR) as DefaultFor[]).map((k) => (
            <SheetRow key={k} icon={FOR[k].icon} title={FOR[k].title} subtitle={info.edit ? say(k) : undefined} chevron disabled={!!stuck} why={stuck} onPress={() => setPick(k)} />
          ))}
          <Text variant="caption" tone="muted">
            只影響之後的新檔案。
          </Text>
        </FormBlock>
        <FormBlock title="管理">
          <SheetRow icon="pie-chart-outline" title="整理空間" subtitle="每一類佔多少、重複的、很久沒打開的" chevron disabled={!info.edit} why={info.edit ? undefined : "只有主人可以整理"} onPress={() => setTidy(true)} />
          <SheetRow icon="trash-outline" title="回收桶" subtitle="刪掉的檔案留 30 天，可以拿回來" chevron disabled={!info.edit} why={info.edit ? undefined : "只有主人可以打開"} onPress={() => setBin(true)} />
          <SheetRow icon="link-outline" title="解除 LINE 綁定" disabled={!!bound} why={bound} onPress={() => void unbind()} />
        </FormBlock>
        <FormBlock title="容量和使用規則">
          {o ? (
            <>
              <QuotaFolds o={o} />
              <TermsList o={o} minRank={mine?.minRank ?? o.tiers[0]?.name ?? ""} />
            </>
          ) : (
            <SkeletonRows count={3} />
          )}
        </FormBlock>
      </View>
      {pick ? <LevelSheet title={`${FOR[pick].title}，預設誰看得到`} now={{ level: now(pick)?.level ?? (pick === "line" ? "public" : null) }} from={{ new: pick }} ask={pick === "upload" ? { on: !now("upload"), onPick: () => void setDefault("upload", null) } : undefined} onPick={(to) => void setDefault(pick, to)} onClose={() => setPick(null)} /> : null}
      {tidy ? <TidySheet owner={info.who.id} onClose={() => setTidy(false)} /> : null}
      {bin ? <BinSheet owner={info.who.id} onClose={() => setBin(false)} /> : null}
    </BottomSheet>
  );
}
