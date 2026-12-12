import type { ComponentProps } from "react";
import { MemberHeader } from "@/features/member-header";
import { useApi, useSession } from "@/state/session";

const FOUNDER_TITLE = "寰宇創辦人";

/**
 * 本人的個人資訊卡（套件元件，杜杜龍 2026-12-10）：「我」頁、我的清單（主人頁與分享出去的公開頁）、首頁、至尊模式頁共用。
 * 版面和別人的資訊卡完全一樣（三行：名字獎銜／年資･會員編號･中心／所有職稱，杜杜龍 2026-12-10）；這個元件只負責自動帶本人的職稱。
 * 職稱：有傳 jobTitle 就用它（公開清單＝清單主人的職稱，伺服器即時向會員中心讀）；沒傳且是登入者本人，就讀 /me/central-profile。不保存。
 */
export function SelfInfoCard({ jobTitle, ...props }: Omit<ComponentProps<typeof MemberHeader>, "jobTitle"> & { jobTitle?: string | null }) {
  const me = useSession().member;
  const own = jobTitle === undefined && !props.member.demo && !!me && me.sub === props.member.sub;
  const prof = useApi<{ jobTitle?: string }>(own ? "/me/central-profile" : null);
  // 寰宇創辦人（杜杜龍 2026-12-12）：本人的職稱行最前面也加上，和別人看到的一樣（伺服器給別人看的職稱已經加好）。
  const raw = jobTitle !== undefined ? jobTitle : (prof.data?.jobTitle ?? null);
  const founder = own && !!me?.titles.includes(FOUNDER_TITLE);
  const shown = founder ? [FOUNDER_TITLE, ...(raw ?? "").split(/[,，、]+/).map((t) => t.trim()).filter((t) => t && t !== FOUNDER_TITLE)].join("、") : raw;
  return <MemberHeader {...props} jobTitle={shown} />;
}
