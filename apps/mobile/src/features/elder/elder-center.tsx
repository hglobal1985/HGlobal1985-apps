import { useState, type ReactNode } from "react";
import { useArtGate } from "@/features/courses/art-gate";
import { View } from "react-native";
import type { CenterArt, CourseSummary } from "@/api/client";
import { CenterHero } from "@/features/courses/center-hero";
import { useCoverStats } from "@/features/courses/cover-stats";
import { SearchableAlbum } from "@/features/courses/album-search";
import { CenterMaterialsCard, centerListIds, useHasAmway, useHasFiles } from "@/features/courses/center-list";
import { isHqCenter } from "@/features/courses/center-list-ids";
import { VIEW_TAB_LABEL } from "@/features/courses/download-tab";
import { ScheduleCard, TrafficBox, useCenterSchedules } from "@/features/courses/center-schedule";
import { useCoverMedia } from "@/features/courses/cover-media";
import { canEditCenterArt } from "@/features/courses/center-rights";
import { CenterAlbumLink } from "@/features/courses/center-album-link";
import { centerKeyOf, centerTitle } from "@/features/format";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { CENTER_TAB_DEFAULT_LABEL, centerTabsFor, normalizeCenterTabs, type CenterTabKey } from "@/api/client";
import { space } from "@/theme/tokens";
import { AppText } from "@/ui";
import { ElderBlockHeader } from "./elder-course";

/** 至尊模式的區塊（中心卡用的形狀；原本放在公告檔，公告功能 2026-12-21 移除後搬到這裡）。 */
type ElderBlock = {
  key: string;
  title: string;
  sub?: string;
  body: () => import("react").ReactNode;
  tone?: "yellow";
  badge?: number;
  subOneLine?: boolean;
  titleFit?: boolean;
  onOpen?: () => void;
};

/**
 * 至尊模式進入「中心卡」之後（杜杜龍 2026-11-24）：超派模式中心頁的四個分頁「EDM／課表／重播／列表」，
 * 比照課程頁區塊的做法，改成四條大列（標題＋展開箭頭），**預設全部收起、同一時間只展開一個**；展開後顯示該分頁的內容：
 * EDM＝中心 EDM 相簿（`CoverAlbum`）、課表＝本月課表（`ScheduleCard`）、重播＝這個中心的課程列（呼叫端傳入 `renderCourses`）、列表＝所有課程裡的每個教材（`CenterMaterialsCard`）。
 * 最上面是封面輪播（含訂閱鈕、點閱數，與超派同一個 CenterHero）。內容與超派模式的中心頁是同一批元件，只是排版不同。
 */
export function ElderCenterPage({ center, courses, renderCourses }: { center: string; courses: CourseSummary[]; renderCourses: () => ReactNode }) {
  const { member } = useSession();
  const [open, setOpen] = useState<string | null>(null);
  const cm = useCoverMedia("center", center);
  const artGate = useArtGate(); // 非寰宇限制：中心 EDM／相簿不能點開大圖的原因（杜杜龍 2026-12-16）
  const { config } = useUiConfig();
  const sch = useCenterSchedules(center);
  const info = useApi<Record<string, string>>(member ? "/center-info" : null);
  const address = info.data?.[centerKeyOf(center)];
  const addrUrl = useApi<Record<string, string>>(member ? "/center-address-url" : null).data?.[centerKeyOf(center)];
  const park = useApi<Record<string, string>>(member ? "/center-parking" : null).data?.[centerKeyOf(center)]; // 停車資訊（杜杜龍 2026-12-11）
  // 封面輪播＋訂閱鈕＋點閱數（杜杜龍 2026-11-24）：與超派模式中心頁同一個 CenterHero、同一個封面統計（進來點閱 +1、訂閱後收新課表通知）。
  const centerArt = useApi<CenterArt[]>("/center-art");
  const art = centerArt.data?.find((a) => a.centerKey === centerKeyOf(center) || a.center === center);
  const stats = useCoverStats("center", center, `/courses?center=${encodeURIComponent(center)}`);
  const cardIds = centerListIds(courses, center); // 有勾指導單位的卡（課程卡、清單卡）不列（杜杜龍 2026-12-08：列表、檔案都不列）
  const hasFiles = useHasFiles(cardIds, courses);
  const hasAmway = useHasAmway(cardIds); // 「安麗行動大學」分類（杜杜龍 2026-12-11）
  // 中心卡分類標籤（杜杜龍 2026-12-09，與超派同一份設定 centerTabs，全部中心卡共用）：課表／EDM／列表／相簿的順序、名稱、隱藏照設定；
  // 至尊模式多一條「重播」（這個中心的課程列），固定排在「列表」前面；「附件」有內容才出現，排在「列表」後面。
  const byKey: Record<CenterTabKey | "traffic", ElderBlock[]> = {
    // 寰宇總部專屬「交通方式」（杜杜龍 2026-12-11）：地址＋停車資訊，固定排第一個。
    traffic: [{ key: "traffic", title: "交通方式", body: () => (address || addrUrl || park ? <TrafficBox address={address} addressUrl={addrUrl} parking={park} /> : <AppText tone="muted">還沒有地址與停車資訊。</AppText>) }],
    album: [{ key: "album", title: "EDM", sub: cm.edm.length ? `${cm.edm.length} 張` : undefined, body: () => <><SearchableAlbum blocked={artGate} kind="center" scope="edm" ownerKey={center} title={centerTitle(center)} items={cm.edm} canEdit={canEditCenterArt(member, center)} onChanged={cm.reload} searchRight={<CenterAlbumLink center={center} scope="edm" />} /></> }],
    schedule: [{
      key: "schedule",
      title: "課表",
      body: () => (
        <>
          {sch.data?.items.length ? <ScheduleCard items={sch.data.items} center={center} title={centerTitle(center)} address={address} addressUrl={addrUrl} parking={park} /> : <AppText tone="muted">還沒有課表。中心上傳課表後會顯示在這裡。</AppText>}
        </>
      ),
    }],
    list: [
      { key: "course", title: "重播", sub: `${courses.length} 堂課`, body: renderCourses },
      { key: "list", title: VIEW_TAB_LABEL.list, body: () => (courses.length ? <CenterMaterialsCard courseIds={cardIds} /> : <AppText tone="muted">還沒有教材。</AppText>) },
    ],
    // 「檔案」（杜杜龍 2026-12-08，與超派模式中心頁同一套；2026-12-09 也納入分類標籤設定）：有檔案／連結教材才出現。
    files: [
      ...(hasFiles ? [{ key: "files", title: VIEW_TAB_LABEL.file, body: () => <CenterMaterialsCard courseIds={cardIds} only="files" /> }] : []),
      // 「安麗行動大學」（杜杜龍 2026-12-11）：這個網域的連結算短片、不算附件，另列一條，排在「附件」後面。
      ...(hasAmway ? [{ key: "amway", title: VIEW_TAB_LABEL.amway, body: () => <CenterMaterialsCard courseIds={cardIds} only="amway" /> }] : []),
    ],
    // 相簿（杜杜龍 2026-12-09，與超派模式中心頁同一套）：中心封面照片（活動相片），最下方文字連結到「課程 › 相簿」看完整版。
    photos: [{ key: "photos", title: "相簿", sub: cm.cover.length ? `${cm.cover.length} 張` : undefined, body: () => <><SearchableAlbum blocked={artGate} kind="center" scope="cover" ownerKey={center} title={centerTitle(center)} items={cm.cover} canEdit={canEditCenterArt(member, center)} onChanged={cm.reload} searchRight={<CenterAlbumLink center={center} scope="cover" />} /></> }],
  };
  const tabs = centerTabsFor(normalizeCenterTabs(config.centerTabs), isHqCenter(center)); // 寰宇總部只留 EDM、相簿（杜杜龍 2026-12-09）
  const blocks: ElderBlock[] = [
    // 自訂名稱：有改過才換（「列表」的預設名稱在至尊模式仍是「列表」，因為「重播」是上面那條課程列）。
    ...tabs.flatMap((t) => byKey[t.key].map((b) => (b.key === t.key && t.key !== "traffic" && t.label !== CENTER_TAB_DEFAULT_LABEL[t.key] ? { ...b, title: t.label } : b))),
  ];
  return (
    <View style={{ gap: space.md }}>
      <CenterHero inline art={art} media={cm.carousel} stats={stats} title={centerTitle(center)} />
      {blocks.map((b) => {
        const on = open === b.key;
        return (
          <View key={b.key} style={{ gap: space.sm }}>
            <ElderBlockHeader title={b.title} sub={b.sub} subOneLine={b.subOneLine} titleFit={b.titleFit} tone={b.tone} badge={b.badge} on={on} onPress={() => (on ? setOpen(null) : (setOpen(b.key), b.onOpen?.()))} />
            {on ? b.body() : null}
          </View>
        );
      })}
    </View>
  );
}
