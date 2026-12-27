/**
 * 可以取網址的地方都放這一塊：打一個字，完整的網址就跟著變；點一下就複製（杜杜龍 2026-12-27）。
 * line＝名稱下面的那一行（沒有框）；沒給＝「網址」設定裡的那一塊。
 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { flashText } from "./flash.ts";
import { Icon } from "./icon";
import { Press } from "./press";
import { copyText, fullUrl } from "./share";
import { Text } from "./text.tsx";

export type UrlBoxProps = {
  /** 站內路徑；還沒有網址是 null，只寫 say。 */
  path: string | null;
  /** 現在就打得開（已經發布、已經存好）。 */
  live?: boolean;
  /** 什麼時候才打得開：「發布」「儲存」。 */
  when?: string;
  /** 不能用的原因。 */
  bad?: string;
  say?: string;
  /** 另一個也打得開的。 */
  also?: string | null;
  /** 還不能複製的原因（號碼還沒確定）。 */
  wait?: string;
  line?: boolean;
};
const wrap = { overflowWrap: "anywhere" } as object;
/** 給人看的完整網址：中文照原樣寫；打到一半的怪字（單獨一個 %）也不會壞掉。 */
export function showUrl(path: string): string {
  const full = fullUrl(path);
  try {
    return decodeURI(full);
  } catch {
    return full;
  }
}
export function UrlBox({ path, live, when = "發布", bad, say, also, wait, line }: UrlBoxProps) {
  const { c, sz, sp } = useTheme();
  const url = path && showUrl(path);
  const copy = () => (wait ? flashText(wait, "plain") : void copyText(fullUrl(path!), live ? "網址複製好了" : `網址複製好了，${when}以後才打得開`));
  const can = !!url && !bad;
  const head = bad ? "這樣取不能用" : !url ? "還沒有網址" : `${live ? "現在" : `${when}後`}的完整網址${wait ? "" : "（點一下複製）"}`;
  const note = bad || say;
  const body = (
    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
      {line ? null : (
        <Text variant="caption" bold tone={bad ? "danger" : "accent"}>
          {head}
        </Text>
      )}
      {url ? (
        <Text variant={line ? "callout" : "body"} bold={!line} tone={line ? (bad ? "danger" : "muted") : undefined} style={wrap}>
          {line ? url.replace(/^https?:\/\//, "") : url}
        </Text>
      ) : null}
      {also && !line ? <Text variant="callout" style={wrap}>{`${showUrl(also)}（也打得開）`}</Text> : null}
      {note && (!line || bad || !url) ? (
        <Text variant="caption" tone={bad ? "danger" : "muted"}>
          {note}
        </Text>
      ) : null}
    </View>
  );
  const row = { flexDirection: "row", alignItems: "center", gap: sp(line ? 6 : 10) } as const;
  const box = line ? ({ ...row, minHeight: sz(44) } as const) : ({ ...row, minHeight: sz(56), borderRadius: 14, backgroundColor: bad ? c.dangerSoft : c.accentSoft, padding: sp(12) } as const);
  const lead = line ? <Icon name="ph-link-bold" size={18} color={bad ? c.danger : c.accentText} /> : null;
  return can ? (
    <Press squeeze="row" label={wait ? `網址 ${url}` : `複製網址 ${url}`} onPress={copy} style={box}>
      {lead}
      {body}
      {wait ? null : <Icon name="ph-copy-bold" size={18} color={c.accentText} />}
    </Press>
  ) : (
    <View aria-live="polite" style={box}>
      {lead}
      {body}
    </View>
  );
}
