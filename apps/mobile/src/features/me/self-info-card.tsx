import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";
import { FOUNDER_TITLE, MemberHeader } from "@/features/member-header";
import { centerTitle } from "@/features/format";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { Pill } from "@/ui";

/**
 * 本人的個人資訊卡（套件元件，杜杜龍 2026-12-10）：「我」頁、我的最愛（主人頁與分享出去的公開頁）、首頁、至尊模式頁共用。
 * 版面和別人的資訊卡完全一樣（三行：名字獎銜／年資･會員編號･中心／所有職稱，杜杜龍 2026-12-10）；這個元件只負責自動帶本人的職稱。
 * 職稱：有傳 jobTitle 就用它（公開清單＝清單主人的職稱，伺服器即時向會員中心讀）；沒傳且是登入者本人，就讀 /me/central-profile。不保存。
 */
export function SelfInfoCard({ jobTitle, withPills, ...props }: Omit<ComponentProps<typeof MemberHeader>, "jobTitle"> & { jobTitle?: string | null; withPills?: boolean }) {
  const me = useSession().member;
  const own = jobTitle === undefined && !props.member.demo && !!me && me.sub === props.member.sub;
  const prof = useApi<{ jobTitle?: string }>(own ? "/me/central-profile" : null);
  // 檢視身份（杜杜龍 2026-12-15）：被檢視者的職稱由 /me 一起帶回（member.jobTitle），不能讀 /me/central-profile（要本人 Token）。
  const viewAsTitle = jobTitle === undefined && props.member.viewAs ? (props.member.jobTitle ?? null) : undefined;
  const head = <MemberHeader {...props} hideInfo={withPills ? !!props.member.center || props.hideInfo : props.hideInfo} jobTitle={jobTitle !== undefined ? jobTitle : viewAsTitle !== undefined ? viewAsTitle : (prof.data?.jobTitle ?? null)} />;
  if (!withPills) return head;
  return (
    <View style={{ width: "100%", alignItems: "center" }}>
      {head}
      <SelfPills member={props.member} />
    </View>
  );
}

/**
 * 名片下方的膠囊列（職務膠囊＋中心膠囊；杜杜龍 2026-12-15：首頁與「我」頁統一，以「我」頁為準）。
 * 有中心時名片列不再寫中心文字，中心只用這裡的中心膠囊顯示。
 */
export function SelfPills({ member }: { member: ComponentProps<typeof MemberHeader>["member"] }) {
  const titles = member.titles ?? [];
  return (
    <View style={styles.pills}>
      {/* 「寰宇創辦人」金黃色膠囊已移除（杜杜龍 2026-12-15）；創辦人的特殊權限不變。 */}
      {titles.some((t) => t !== FOUNDER_TITLE) ? titles.filter((t) => t !== FOUNDER_TITLE).map((t) => <Pill key={t} label={t} />) : titles.includes(FOUNDER_TITLE) ? null : <Pill label={member.role === "admin" ? "管理員" : "學員"} />}
      {member.center ? <Pill label={centerTitle(member.center)} tone="accent" /> : null}
      {/* 檢視身份不顯示「測試帳號」（杜杜龍 2026-12-15：要和會員實際登入看到的一模一樣）。 */}
      {member.demo && !member.viewAs ? <Pill label="測試帳號" tone="warning" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pills: { flexDirection: "row", flexWrap: "wrap", gap: space.xs + 2, marginTop: space.xs, justifyContent: "center" },
});
