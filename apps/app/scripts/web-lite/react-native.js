/** expo-router 等套件用到的那幾個 react-native 元件（原本會把清單、動畫、視窗…整套帶進來）。 */
export { default as Appearance } from "react-native-web/dist/exports/Appearance";
export { default as AppState } from "react-native-web/dist/exports/AppState";
export { default as Dimensions } from "react-native-web/dist/exports/Dimensions";
export { default as I18nManager } from "react-native-web/dist/exports/I18nManager";
/** 網址由換頁程式自己讀，這裡只要有這幾個名字。 */
export const Linking = { getInitialURL: async () => location.href, addEventListener: () => ({ remove() {} }), canOpenURL: async () => true, openURL: async (url) => void window.open(url, "_blank", "noopener") };
export { default as Platform } from "react-native-web/dist/exports/Platform";
export { default as StyleSheet } from "react-native-web/dist/exports/StyleSheet";
export { default as Text } from "react-native-web/dist/exports/Text";
export { default as View } from "react-native-web/dist/exports/View";
export { default as useColorScheme } from "react-native-web/dist/exports/useColorScheme";
