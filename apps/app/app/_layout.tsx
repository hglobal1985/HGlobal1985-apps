import { createStandardRouterNavigator } from "expo-router/build/standard-navigation";
import { StackRouter } from "expo-router/build/react-navigation/routers";
import { View } from "react-native";
const Pages = createStandardRouterNavigator(({ state, descriptors }: any) => <View style={{ flex: 1 }}>{state.routes.map((r: any, i: number) => descriptors[r.key].render())}</View>, StackRouter as any);
export default function Root() {
  return <Pages />;
}
