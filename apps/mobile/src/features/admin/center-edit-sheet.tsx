import { EditSheet } from "@/features/course-edit/edit-sheet";
import { centerTitle } from "@/features/format";
import type { CenterArt } from "@/api/client";
import { CenterAddressField } from "./center-address-field";
import { CenterParkingField } from "./center-parking-field";
import { CenterBroadcastEditor } from "./center-broadcast-editor";
import { CenterCoverPhotos } from "./center-cover-photos";
import { CenterScheduleEditor } from "./center-schedule-editor";
import { CenterNameField } from "./center-name-field";
import { ThumbBadgeEditor } from "./thumb-badge-editor";
import { CenterTabsEditor } from "./center-tabs-editor";
import { isSuperAdmin } from "@/lib/roles";
import { useSession } from "@/state/session";
import { FormBlock, SettingsBlocks, SpecialRulesBanner } from "@/ui";
import { isHqCenter } from "@/features/courses/center-list-ids";
import { centerSpecialRules } from "@/features/special-rules";

/** 中心頁 TopBar「編輯」面板：名稱、地址、中心首頁圖、封面輪播照片、廣播公告（2026-11-21 由 courses-view.tsx 拆出來，只有管理者打開時才下載）。 */
export function CenterEditSheet({ center, address, addressUrl = "", parking = "", onParkingSaved, onClose, onAddressSaved, onArtChanged, onBroadcastChanged, onScheduleChanged, onCoverChanged }: { center: string; address: string; /** 地址的地圖網址（杜杜龍 2026-12-11） */ addressUrl?: string; /** 停車資訊（杜杜龍 2026-12-11） */ parking?: string; onParkingSaved?: () => void; art?: CenterArt | null; onClose: () => void; onAddressSaved: () => void; onArtChanged: () => void; onBroadcastChanged: () => void; onScheduleChanged: () => void; /** 封面輪播照片或「顯示 EDM」勾選變動後，重新讀取中心頁封面。 */ onCoverChanged: () => void }) {
  const { member } = useSession();
  const admin = isSuperAdmin(member);
  return (
    <EditSheet title={`編輯${centerTitle(center)}`} onClose={onClose} hideSave>
      {/* 設定面板的區塊一律「標題＋展開／收起」、預設收起（杜杜龍 2026-12-09，SettingsBlocks＝全站唯一模組）。 */}
      <SettingsBlocks>
        {/* 第一行：本卡特殊規則（杜杜龍 2026-12-09，有特殊才顯示、只能看） */}
        <SpecialRulesBanner rules={centerSpecialRules(center)} />
        <FormBlock title="基本資料">
          <CenterNameField key={center} center={center} />
          <CenterAddressField center={center} current={address} currentUrl={addressUrl} onSaved={onAddressSaved} />
          <CenterParkingField center={center} current={parking} onSaved={onParkingSaved ?? onAddressSaved} />
        </FormBlock>
        {admin ? (
          <FormBlock title="分類標籤（全部中心卡共用）" hint="中心頁上方「課表／EDM／重播／附件／相簿」的名稱、順序、顯示或隱藏；改一次，所有中心卡一起變。">
            <CenterTabsEditor />
          </FormBlock>
        ) : null}
        <CenterCoverPhotos center={center} onChanged={() => { onCoverChanged(); onArtChanged(); }} />
        <ThumbBadgeEditor kind="center" id={center} label={centerTitle(center)} />
        <FormBlock title="廣播公告">
          <CenterBroadcastEditor center={center} onChanged={onBroadcastChanged} />
        </FormBlock>
        {/* 寰宇總部沒有「課表」分頁，不顯示課表管理（杜杜龍 2026-12-09） */}
        {isHqCenter(center) ? null : (
          <FormBlock title="課表管理">
            <CenterScheduleEditor center={center} onChanged={onScheduleChanged} />
          </FormBlock>
        )}
      </SettingsBlocks>
    </EditSheet>
  );
}

/** 中心頁右下「＋新增教材 › 上傳課表」直接開的面板（杜杜龍 2026-11-21）：只有課表管理，上傳後立刻出現在中心頁。 */
export function CenterScheduleSheet({ center, onClose, onChanged }: { center: string; onClose: () => void; onChanged: () => void }) {
  return (
    <EditSheet title={`上傳${centerTitle(center)}課表`} onClose={onClose} hideSave>
      <CenterScheduleEditor center={center} onChanged={onChanged} />
    </EditSheet>
  );
}
