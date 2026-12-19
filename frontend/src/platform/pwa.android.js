
import {
  migrateAndroidCache,
} from "../services/androidCacheMigration";

// Android uses bundled Capacitor assets,
// not a PWA service worker.

export const registerSW = async () => {
  const reloadRequired =
    await migrateAndroidCache();

  if (reloadRequired) {
    console.info(
      "[TaskFlow Android] Reloading after cache migration"
    );

    window.location.reload();

    return true;
  }

  return false;
};
