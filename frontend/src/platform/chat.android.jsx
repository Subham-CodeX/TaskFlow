import { Capacitor } from "@capacitor/core";

export {
  default as ChatPage,
} from "../pages/ChatPage";

export {
  default as ChatSyncBridge,
} from "../components/chat/ChatSyncBridge";

export const chatEnabled =
  Capacitor.getPlatform() === "android" &&
  Capacitor.isNativePlatform();

export {
  FaComments as ChatIcon,
} from "react-icons/fa";

export {
  default as NotificationNavigationBridge,
} from "../components/chat/NotificationNavigationBridge";