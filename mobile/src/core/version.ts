import { Platform } from "react-native";
import * as Updates from "expo-updates";

/** Version, update and platform in one line, for support mails and error reports. */
export const APP_VERSION_LINE = () =>
  `${Updates.runtimeVersion ?? "dev"} · ${Updates.updateId ? Updates.updateId.slice(0, 8) : "build"} · ${Platform.OS} ${String(Platform.Version ?? "")}`;
