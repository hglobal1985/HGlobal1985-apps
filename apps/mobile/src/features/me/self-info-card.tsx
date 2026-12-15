import type { ComponentProps } from "react";
import { MemberHeader } from "@/features/member-header";
import { useApi, useSession } from "@/state/session";

/**
 * 本人的個人資訊卡（套件元件，杜杜龍 2026-12-10）：「我」頁、我的最愛（主人頁與分享出去的公開頁）、首頁、至尊模式頁共用。
 * 版面和別人的資訊卡完全一樣（三行：名字獎銜／年資･會員編號･中心／所有職稱，杜杜龍 2026-12-10）；這個元件只負責自動帶本人的職稱。
 * 職稱：有傳 jobTitle 就用它（公開清單＝清單主人的職稱，伺服器即時向會員中心讀）；沒傳且是登入者本人，就讀 /me/central-profile。不保存。
 */
export function SelfInfoCard({ jobTitle, ...props }: Omit<ComponentProps<typeof MemberHeader>, "jobTitle"> & { jobTitle?: string | null }) {
  const me = useSession().member;
  const own = jobTitle === undefined && !props.member.demo && !!me && me.sub === props.member.sub;
  const prof = useApi<{ jobTitle?: string }>(own ? "/me/central-profile" : null);
  // 檢視身份（杜杜龍 2026-12-15）：被檢視者的職稱由 /me 一起帶回（member.jobTitle），不能讀 /me/central-profile（要本人 Token）。
  const viewAsTitle = jobTitle === undefined && props.member.viewAs ? (props.member.jobTitle ?? null) : undefined;
  return <MemberHeader {...props} jobTitle={jobTitle !== undefined ? jobTitle : viewAsTitle !== undefined ? viewAsTitle : (prof.data?.jobTitle ?? null)} />;
}
