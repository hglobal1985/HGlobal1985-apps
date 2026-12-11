import type { CourseDetail } from "@/api/client";
import { CoverAlbum } from "@/features/courses/album";
import { useCoverMedia } from "@/features/courses/cover-media";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { AppText, FormBlock, Section, SettingsBlocks } from "@/ui";
import { EdmManager } from "./edm-manager";
import { SeriesEdm } from "./series-edm";

type Props =
  | { kind: "course"; course: CourseDetail; onChanged: () => void; onClose: () => void }
  | { kind: "series"; series: string; title: string; edmUrl?: string | null; onChanged: () => void; onClose: () => void };

/**
 * 「封面」面板（杜杜龍 2026-12-11：EDM 和封面是同一個東西，整合成一個模組）：
 * 上面＝EDM 封面圖（上傳海報、裁切 16:9 封面），下面＝封面輪播相簿（排序、刪除；新增照片走右下角＋「上傳封面照片」）。
 * 課程卡、清單卡、系列卡一律打開這一個（右上角 CoverEditButton）；中心卡的封面在中心編輯面板（中心沒有 EDM 圖）。
 */
export function CoverSheet(props: Props) {
  const kind = props.kind;
  const key = kind === "course" ? props.course.id : props.series;
  const title = kind === "course" ? props.course.title : props.title;
  const cm = useCoverMedia(kind, key);
  return (
    <EditSheet title={`「${title}」封面`} onClose={props.onClose} hideSave>
      <SettingsBlocks>
        {kind === "course" ? <EdmManager course={props.course} onChanged={props.onChanged} /> : (
          <Section title="系列海報（EDM）與封面">
            <SeriesEdm series={props.series} edmUrl={props.edmUrl} onChanged={props.onChanged} />
          </Section>
        )}
        <FormBlock title={`封面輪播相簿（${cm.items.length}）`} hint="有輪播照片時，封面會先輪播這些照片；沒有才顯示上面的 EDM 封面圖。" defaultOpen>
          <AppText variant="caption" tone="muted">新增照片請按右下角綠色＋ ›「上傳封面照片」。</AppText>
          <CoverAlbum kind={kind} ownerKey={key} title={title} items={cm.items} canEdit onChanged={() => (cm.reload(), props.onChanged())} />
        </FormBlock>
      </SettingsBlocks>
    </EditSheet>
  );
}
