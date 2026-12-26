/** 瀏海、底部橫條佔多高，由我們自己量（packages/kit/src/theme/safe-area.web.tsx）；原廠這一套只留名字一樣的殼。 */
import { createContext, useContext } from "react";

const ZERO = { top: 0, right: 0, bottom: 0, left: 0 };
export const initialWindowMetrics = null;
export const SafeAreaInsetsContext = createContext(ZERO);
export const SafeAreaFrameContext = createContext({ x: 0, y: 0, width: 0, height: 0 });
export const useSafeAreaInsets = () => useContext(SafeAreaInsetsContext) ?? ZERO;
export const useSafeAreaFrame = () => useContext(SafeAreaFrameContext);
export const SafeAreaProvider = ({ children }) => children;
