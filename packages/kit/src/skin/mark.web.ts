/** 現在穿哪一款，記在 <html> 上：舞台和伺服器先畫的外框照它換顏色（apps/app/stage/view/skins.ts）。 */
export const markSkin = (id: string): void => {
  if (id === "classic") delete document.documentElement.dataset.skin;
  else document.documentElement.dataset.skin = id;
};
