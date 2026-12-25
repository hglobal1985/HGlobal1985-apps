import { createRoot } from "react-dom/client";
import { ctx } from "expo-router/_ctx";
import { ExpoRoot } from "expo-router/build/ExpoRoot";
import { createElement } from "react";
createRoot(document.getElementById("root")).render(createElement(ExpoRoot, { context: ctx }));
