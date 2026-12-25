/** 中心、相簿的設定（負責：6 走）。舊的 centerTabs 一起換成新的分頁代號。 */
const TAB = { schedule: "schedule", album: "edm", list: "replay", files: "files", photos: "album" };

export default {
  name: "walk",
  after: ["people", "catalog", "settings"],
  takes: [],
  skipSettings: { "ui_config.app.albumScope": "相簿照片現在一律存成 AVIF（和原本選的「全部相簿」一樣），不用再選範圍" },
  run(m) {
    const app = (k, def) => m.setting(`ui_config.app.${k}`, def);
    m.putSetting("album", { photoSec: app("coverSec", 2), videoSec: app("videoMaxSec", 60), videoMb: app("videoMaxMb", 25) });
    const tabs = m.setting("ui_config.centerTabs", []);
    if (tabs.length) m.putSetting("center_tabs", { list: tabs.filter((t) => TAB[t.key]).map((t) => ({ key: TAB[t.key], label: t.label, hidden: !!t.hidden })) });
  },
  check() {},
};
