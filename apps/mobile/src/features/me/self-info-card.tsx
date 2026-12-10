import type { ComponentProps } from "react";
import { MemberHeader } from "@/features/member-header";
import { useApi, useSession } from "@/state/session";

/**
 * 本人的個人資訊卡（套件元件，杜杜龍 2026-12-10）：「我」頁、我的清單（主人頁與分享出去的公開頁）、首頁、至尊模式頁共用。
 * 和別人的資訊卡唯一不同：職稱**不輪播**，完整列出設定的所有職稱（多個職稱獨立一行）。
 * 職稱：有傳 jobTitle 就用它（公開清單＝清單主人的職稱，伺服器即時向會員中心讀）；沒傳且是登入者本人，就讀 /me/central-profile。不保存。
 */
export function SelfInfoCard({ jobTitle, ...props }: Omit<ComponentProps<typeof MemberHeader>, "jobTitle" | "titleMode"> & { jobTitle?: string | null }) {
  const me = useSession().member;
  const own = jobTitle === undefined && !props.member.demo && !!me && me.sub === props.member.sub;
  const prof = useApi<{ jobTitle?: string }>(own ? "/me/central-profile" : null);
  return <MemberHeader {...props} jobTitle={jobTitle !== undefined ? jobTitle : (prof.data?.jobTitle ?? null)} titleMode="all" />;
}
