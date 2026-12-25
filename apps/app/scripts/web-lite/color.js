/** 瀏覽器本來就看得懂各種顏色寫法，不用帶一整張顏色名稱表來換算。透明度另外給的（陰影）用 color-mix。 */
export default function normalizeColor(color, opacity = 1) {
  if (color == null) return undefined;
  const c = typeof color === "number" ? `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},${(((color >> 24) & 255) / 255).toFixed(2)})` : color;
  return opacity === 1 ? c : `color-mix(in srgb, ${c} ${opacity * 100}%, transparent)`;
}
