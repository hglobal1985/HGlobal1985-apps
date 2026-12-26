/** 登入方式：加一種、拿掉一種。至少要留一種，不然以後進不來。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, put, refresh, useApi } from "@kit/data";
import { type Provider, startUrl } from "@kit/session/core.ts";
import { fromHomeIcon, goAway } from "@kit/session/old";
import { useTheme } from "@kit/theme";
import { Button, ErrorView, flashText, FormBlock, ListRow, LoginMark, SkeletonRows, undoBar } from "@kit/ui";
import type { MyLogin } from "@shared/id-api.ts";
import { agoText } from "@shared/time.ts";
import { askAgain } from "../../line/auto.ts";

const PATH = "/id/login/list";
type Answer = { logins: MyLogin[]; open: { id: Provider; name: string }[] };

/** 去會員中心登入那一種，回來就加好了（做完由網站說「已經加上」）。 */
async function addWay(via: Provider): Promise<void> {
  const { url } = await api<{ url: string }>("POST", "/id/login/add", { provider: via });
  // 加上 LINE 登入：回來以後馬上把官方 LINE 也綁好。
  if (via === "line") askAgain();
  const link = new URL(url).searchParams.get("link") ?? "";
  goAway(`${startUrl(via, "/me/settings/account", fromHomeIcon())}&link=${encodeURIComponent(link)}`);
}

export function Ways() {
  const { c, look, sp } = useTheme();
  const { data, fail, reload } = useApi<Answer>(PATH);
  const [busy, setBusy] = useState<Provider | null>(null);
  if (!data) return <FormBlock title="登入方式">{fail ? <ErrorView compact fail={fail} onRetry={reload} /> : <SkeletonRows count={2} />}</FormBlock>;
  const mine = data.logins;
  const more = data.open.filter((o) => !mine.some((x) => x.provider === o.id));
  const add = async (via: Provider) => {
    setBusy(via);
    try {
      await addWay(via);
    } catch (e) {
      flashText(errorText(e), "bad");
      setBusy(null);
    }
  };
  // 拿掉以後要重新登入一次才加得回來，沒辦法幫他還原：所以等五秒、他沒按「復原」才真的送出去
  const drop = (x: MyLogin) => {
    put(PATH, { ...data, logins: mine.filter((y) => y !== x) });
    undoBar(`以後不能用 ${x.name} 登入`, { undo: () => put(PATH, data), commit: () => api("POST", "/id/login/remove", { provider: x.provider }).finally(() => refresh(PATH)) });
  };
  const ink = look.dark ? "#FFFFFF" : "#000000"; // 規矩例外：蘋果規定它的標誌只能用全黑或全白
  return (
    <FormBlock title="登入方式" hint={more.length ? "多加一種，手機換掉或忘記用哪一種時還進得來。" : undefined}>
      <View>
        {mine.map((x, i) => (
          <ListRow
            key={x.provider}
            leading={<LoginMark via={x.provider} size={30} ink={ink} />}
            title={x.name}
            subtitle={[x.email, x.lastAt ? `${agoText(x.lastAt)}用過` : ""].filter(Boolean).join("・") || undefined}
            note={mine.length === 1 ? "只剩這一種，先加另一種才能拿掉" : undefined}
            right={<Button size="small" variant="ghost" label="拿掉" disabled={mine.length === 1} onPress={() => drop(x)} />}
            line={i < mine.length - 1}
          />
        ))}
      </View>
      {more.length ? (
        <View style={{ gap: sp(8), borderTopWidth: 1, borderColor: c.border, paddingTop: sp(12) }}>
          {more.map((o) => (
            <Button key={o.id} variant="secondary" fullWidth label={`加上 ${o.name}`} iconNode={<LoginMark via={o.id} size={22} ink={ink} />} loading={busy === o.id} disabled={!!busy && busy !== o.id} onPress={() => void add(o.id)} />
          ))}
        </View>
      ) : null}
    </FormBlock>
  );
}
