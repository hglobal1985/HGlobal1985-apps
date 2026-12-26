/** 要登入才能用的地方。只有確定是訪客才顯示；還在認、會員中心忙的時候不可以叫人登入。 */
import type { ReactNode } from "react";
import { go } from "../layers/go.ts";
import { herePath } from "../session/old";
import { useSession } from "../session/session.ts";
import { Button } from "./button.tsx";
import { EmptyState } from "./empty-state.tsx";
import type { IconName } from "./icon";
import { Loading } from "./loading.tsx";

export function LoginPrompt({ title = "登入後就能用", body, icon = "person-circle", compact }: { title?: string; body?: string; icon?: IconName; compact?: boolean }) {
  const { state } = useSession();
  // 用的地方忘了先看是不是訪客，也不會叫已經登入的人登入。
  if (state === "unknown") return compact ? null : <Loading text="正在認你是誰" />;
  return <EmptyState compact={compact} icon={icon} title={title} body={body} action={<Button label="登入" onPress={() => go(`/gate?back=${encodeURIComponent(herePath())}`)} />} />;
}
/** 整頁都要登入：`<MemberOnly title="登入後可以看你的清單">…</MemberOnly>` */
export function MemberOnly({ children, ...prompt }: { children: ReactNode; title?: string; body?: string; icon?: IconName }) {
  return useSession().viewer ? children : <LoginPrompt {...prompt} />;
}
