/** 設定頁裡「按了去別頁」的入口。新增一頁：在這裡加一列，再放路由檔 app/me/settings/<名字>.tsx。 */
import type { IconName } from "@kit/ui";

export type SettingLink = { title: string; sub: string; icon: IconName; href: string; /** 登入的人才有。 */ member?: boolean; /** 協助窗口、審核員才有（審核員自動負責自己的中心）。 */ helper?: boolean };
export const SETTING_LINKS: { title: string; items: SettingLink[] }[] = [
  {
    title: "看影片",
    items: [
      { title: "字幕", sub: "大小、顏色、底色，選好馬上看得到", icon: "text-outline", href: "/me/settings/captions" },
      { title: "短影音", sub: "離開時要暫停，還是繼續播聲音", icon: "play-circle-outline", href: "/me/settings/reels" },
      { title: "獎章樣式", sub: "你看到的獎章要用哪一版的圖", icon: "ribbon-outline", href: "/me/settings/badges", member: true },
      { title: "我的關鍵字", sub: "逐字稿常認錯的名字，教它一次就會", icon: "book-outline", href: "/me/settings/glossary", member: true },
    ],
  },
  {
    title: "帳號和通知",
    items: [
      { title: "通知", sub: "哪些要響、哪些要寄信", icon: "notifications-outline", href: "/me/settings/notices", member: true },
      { title: "基本資料", sub: "名字、中心、獎銜、安麗資料", icon: "person-circle-outline", href: "/me/settings/profile", member: true },
      { title: "帳號與登入", sub: "登入方式、登入中的裝置、下載資料、刪除帳號", icon: "phone-portrait-outline", href: "/me/settings/account", member: true },
      { title: "我負責的會員", sub: "幫忙看、幫忙改他們的資料", icon: "people-outline", href: "/me/assist", member: true, helper: true },
    ],
  },
];
