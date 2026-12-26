/** 有東西要拖了：接上原廠的手勢系統。 */
import * as system from "react-native-web/dist/modules/useResponderEvents/ResponderSystem";
import { plug } from "./responder.js";

plug(system);
