/** 其他圖示先在背後下載好，之後換頁圖示就不會晚一拍才出現。 */
import { useEffect } from "react";
import { loadIcons } from "@kit/ui";

export default function LoadIcons() {
  useEffect(() => void loadIcons(), []);
  return null;
}
