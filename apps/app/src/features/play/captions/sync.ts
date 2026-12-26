/**
 * 字幕樣式跟著帳號走：同一個帳號在每一支手機都一樣；訪客只記在這支手機。
 * 帳號裡有存就照帳號的；帳號還沒存過、這支手機調過，就把這支的送上去。
 * 改了還沒送到（沒網路、馬上關掉）的記下來，下次先送，不會被帳號裡舊的蓋掉。
 */
import { useEffect, useRef } from "react";
import { api, put, useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { kv } from "@kit/store";
import { ccStyle, ccTouched, setCcStyle } from "./look.ts";
import { CC_DEFAULT, ccClean, type CcStyle, sameStyle } from "./style.ts";

const PATH = "/me/cc-style";
/** 改了還沒送到帳號的是誰。 */
const OWE = "hg:cc-owe";
/** 連續調好幾下只送最後一次。 */
const WAIT_MS = 800;

function send(me: string): void {
  if (kv.get(OWE) !== me) return;
  kv.del(OWE);
  const style = ccStyle.get();
  put(PATH, { style });
  void api("PUT", PATH, { style }).catch(() => kv.set(OWE, me));
}
export function useCcSync(): void {
  const viewer = useViewer();
  // 用別人的眼光看的時候不同步：那是別人的設定。
  const me = viewer && !viewer.viewAs ? viewer.id : null;
  const { data } = useApi<{ style: CcStyle | null }>(me ? PATH : null, { fresh: 60 });
  const touched = ccTouched.use();
  const seen = useRef(touched);

  useEffect(() => {
    if (!me || !data) return;
    if (!data.style && !sameStyle(ccStyle.get(), CC_DEFAULT)) kv.set(OWE, me);
    if (kv.get(OWE) === me) return send(me);
    if (data.style) setCcStyle(ccClean(data.style), "account");
  }, [me, data]);
  useEffect(() => {
    if (!me || seen.current === touched) return;
    seen.current = touched;
    kv.set(OWE, me);
    const t = setTimeout(() => send(me), WAIT_MS);
    return () => clearTimeout(t);
  }, [me, touched]);
  // 離開這一頁：還沒送的馬上送。
  useEffect(() => () => void (me && send(me)), [me]);
}
