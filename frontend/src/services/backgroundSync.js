import {
  Capacitor,
  registerPlugin,
} from "@capacitor/core";


const BackgroundSync =
  registerPlugin("BackgroundSync");


const isAndroid = () => {

  return (
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === "android"
  );

};


export const scheduleBackgroundSync =
  async () => {

    if (!isAndroid()) {
      return false;
    }

    try {

      const result =
        await BackgroundSync.scheduleSync();

      console.info(
        "[BackgroundSync] Schedule requested"
      );

      return result?.success === true;

    } catch (error) {

      console.warn(
        "[BackgroundSync] Scheduling failed",
        error?.message
      );

      return false;

    }

  };


export const cancelBackgroundSync =
  async () => {

    if (!isAndroid()) {
      return false;
    }

    try {

      const result =
        await BackgroundSync.cancelSync();

      console.info(
        "[BackgroundSync] Cancellation requested"
      );

      return result?.success === true;

    } catch (error) {

      console.warn(
        "[BackgroundSync] Cancellation failed",
        error?.message
      );

      return false;

    }

  };
