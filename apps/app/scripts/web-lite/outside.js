/** expo-router 在網頁上只用到這幾個小功能，不用把 expo、expo-linking 整套帶進來。 */
export const Platform = { OS: "web" };
export const IS_DOM = false;
export const openURL = (url) => Promise.resolve(window.location.assign(url));
export const createURL = (path) => window.location.origin + (path.startsWith("/") ? path : `/${path}`);
export const getLinkingURL = () => window.location.href;
export const addEventListener = () => ({ remove: () => undefined });
export const unwrapDevLaunchURL = (url) => url;
export const isRunningInExpoGo = () => false;
export const requireOptionalNativeModule = () => null;
