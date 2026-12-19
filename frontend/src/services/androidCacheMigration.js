
import { Capacitor } from "@capacitor/core";

const MIGRATION_KEY =
  "taskflow_android_cache_migration_v1";

let migrationPromise = null;

export const migrateAndroidCache = () => {
  if (migrationPromise) {
    return migrationPromise;
  }

  migrationPromise = performMigration();

  return migrationPromise;
};

async function performMigration() {
  // Never modify the website's PWA cache.
  if (
    !Capacitor.isNativePlatform() ||
    Capacitor.getPlatform() !== "android"
  ) {
    return false;
  }

  try {
    if (
      localStorage.getItem(MIGRATION_KEY) === "true"
    ) {
      return false;
    }

    console.info(
      "[Cache Migration] Checking Android cache"
    );

    let reloadRequired = false;


    if ("serviceWorker" in navigator) {
      const registrations =
        await navigator.serviceWorker.getRegistrations();

      if (navigator.serviceWorker.controller) {
        reloadRequired = true;
      }

      for (const registration of registrations) {
        const removed =
          await registration.unregister();

        if (removed) {
          reloadRequired = true;
        }
      }
    }


    if ("caches" in window) {
      const cacheNames = await caches.keys();

      for (const cacheName of cacheNames) {
        const removed =
          await caches.delete(cacheName);

        if (removed) {
          reloadRequired = true;
        }
      }
    }


    localStorage.setItem(
      MIGRATION_KEY,
      "true"
    );

    console.info(
      "[Cache Migration] Completed successfully"
    );

    return reloadRequired;

  } catch (error) {
    console.error(
      "[Cache Migration] Failed:",
      error
    );

    return false;
  }
}
