import type { NoticeTypeDef } from "./def.ts";

/** 「watch」這一區會發的通知。 */
export const watchNotices = {
  video_down: { label: "影片播不出來", desc: "有人看課時影片播不出來，按了「通知網站管理員」（給超級管理員，同一支影片一天併成一則）", group: "system", icon: "warning", push: "quiet", staff: true },
  nas_down: { label: "連不到 NAS", desc: "放短影音微信影片的 NAS 停電、斷網、關機，連續好幾次沒有回應（只給超級管理員；每斷一次通知一次，10 分鐘內沒在這裡看到就再寄 Email）", group: "system", icon: "warning", push: "quiet", email: true, staff: true },
  nas_back: { label: "NAS 恢復了", desc: "連不到 NAS 的通知發過以後，又連得到了（只給超級管理員；可以在「NAS 影片庫」關掉）", group: "system", icon: "checkmark-circle", push: "quiet", staff: true },
} satisfies Record<string, NoticeTypeDef>;
