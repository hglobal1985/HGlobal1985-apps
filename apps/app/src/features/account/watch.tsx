/**
 * 每一頁都在跑的會員小程式（shell/always.tsx 載入），畫面上沒有東西：
 * ①從別人的邀請連結來的，記下是誰，跟伺服器說有人點了 ②要做的事得先有基本資料，帶他去填 ③記一下用哪一種手機（一小時一次）
 * ④有空時先把通行證下載好：會場常常沒有網路，到了門口才打不開就來不及了 ⑤自己挑過獎章樣式的，換成他那一版。
 */
import { usePathname } from "expo-router";
import { useEffect } from "react";
import { AppState } from "react-native";
import { api, askedSetup, warm } from "@kit/data";
import { go, warmPage } from "@kit/layers";
import { serverVersion, useSession } from "@kit/session";
import { herePath } from "@kit/session/old";
import { warmParts } from "@kit/skin";
import { kv } from "@kit/store";
import { warmQr } from "@kit/ui";
import { DEVICE_EVERY_MS } from "@shared/device.ts";
import { INVITE_CODE, INVITE_PARAM } from "@shared/invite.ts";
import { wear } from "./badges/sets.ts";
import { deviceNow, firstUrl, pageTitle } from "./device";
import { keepRef } from "./invite/ref.ts";

const SEEN = "hg:device-at";
/** 打開後先忙正事，過一會兒再下載通行證。 */
const WARM_AFTER = 8000;
let clicked = false;

/** 網址後面帶著 ?r=邀請碼：第一個邀請他的人為準；每打開一次連結算點一次。 */
function noteInvite(): void {
  if (clicked) return;
  clicked = true;
  const url = firstUrl();
  const at = url.indexOf("?");
  const code = at < 0 ? null : new URLSearchParams(url.slice(at).split("#")[0]).get(INVITE_PARAM);
  if (!code || !INVITE_CODE.test(code)) return;
  keepRef(code);
  void api("POST", "/invite/click", { ref: code, path: url.replace(/^https?:\/\/[^/]+/, ""), title: pageTitle() }).catch(() => undefined);
}
async function noteDevice(id: string): Promise<void> {
  const last = kv.get(SEEN) ?? "";
  const [who, at] = last.split("|");
  if (who === id && Date.now() - Number(at) < DEVICE_EVERY_MS) return;
  kv.set(SEEN, `${id}|${Date.now()}`);
  try {
    await api("POST", "/members/device", { ...(await deviceNow()), app: serverVersion.get().slice(0, 7) });
  } catch {
    // 沒送成：下次再試，不影響使用
    kv.set(SEEN, last);
  }
}

export default function AccountWatch() {
  const { state, viewer, viewAs } = useSession();
  const id = viewAs ? undefined : viewer?.id;
  const asked = askedSetup.use();
  const path = usePathname();
  useEffect(noteInvite, []);
  // 打開、換頁、從背景切回來都看一下，「最近使用」才會準；離上次不到一小時就不送
  useEffect(() => {
    if (id) void noteDevice(id);
  }, [id, path]);
  useEffect(() => {
    if (!id) return;
    const sub = AppState.addEventListener("change", (now) => {
      if (now === "active") void noteDevice(id);
    });
    return () => sub.remove();
  }, [id]);
  useEffect(() => {
    if (!id) return;
    const t = setTimeout(() => {
      void warmPage("/me/pass");
      void warmParts("pass");
      void warmQr();
      void warm("/members/am-card");
    }, WARM_AFTER);
    return () => clearTimeout(t);
  }, [id]);
  const badges = viewer?.badgeSet ?? null;
  useEffect(() => {
    // 還不知道是誰（剛打開、沒有網路）：先照手機裡記的
    if (state === "guest" || state === "member") void wear(state === "member" ? badges : null);
  }, [state, badges]);
  useEffect(() => {
    if (asked) go(`/me/join?back=${encodeURIComponent(herePath())}`);
  }, [asked]);
  return null;
}
