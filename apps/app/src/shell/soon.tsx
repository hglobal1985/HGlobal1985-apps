/** 還沒做好的頁面先放這個（每一區做好自己的頁面就換掉）。上線前全部都要換掉，規矩檢查會看。 */
import { EmptyState, Screen } from "@kit/ui";

export function Soon({ title, root }: { title: string; root?: boolean }) {
  return (
    <Screen title={title} root={root}>
      <EmptyState title={`${title}正在做`} body="這一頁的畫面還沒接上來。" />
    </Screen>
  );
}
