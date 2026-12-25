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

const normalizeOwnerId = (ownerId) => {

  const value =
    String(ownerId || "");

  return /^[a-fA-F0-9]{24}$/.test(value)
    ? value
    : null;

};

let operationQueue =
  Promise.resolve();


const queueOperation = (operation) => {

  const result =
    operationQueue.then(operation);

  operationQueue =
    result.catch(() => {});

  return result;

};


export const scheduleBackgroundSync =
  async (ownerId) => {

    if (!isAndroid()) {
      return false;
    }

    const accountId =
      normalizeOwnerId(ownerId);

    if (!accountId) {
      return false;
    }

    return queueOperation(async () => {

      try {

        const result =
          await BackgroundSync.scheduleSync({

            ownerId: accountId,

          });

        console.info(
          "[BackgroundSync] Account sync scheduled"
        );

        return result?.success === true;

      } catch (error) {

        console.warn(
          "[BackgroundSync] Scheduling failed",
          error?.message
        );

        return false;

      }

    });

  };

export const cancelBackgroundSync =
  async (ownerId) => {

    if (!isAndroid()) {
      return false;
    }

    const accountId =
      normalizeOwnerId(ownerId);

    if (!accountId) {
      return false;
    }

    return queueOperation(async () => {

      try {

        const result =
          await BackgroundSync.cancelSync({

            ownerId: accountId,

          });

        console.info(
          "[BackgroundSync] Account sync cancelled"
        );

        return result?.success === true;

      } catch (error) {

        console.warn(
          "[BackgroundSync] Cancellation failed",
          error?.message
        );

        return false;

      }

    });

  };


export const cancelAllBackgroundSync =
  async () => {

    if (!isAndroid()) {
      return false;
    }

    return queueOperation(async () => {

      try {

        const result =
          await BackgroundSync.cancelAllSync();

        console.info(
          "[BackgroundSync] All chat sync cancelled"
        );

        return result?.success === true;

      } catch (error) {

        console.warn(
          "[BackgroundSync] Cancellation failed",
          error?.message
        );

        return false;

      }

    });

  };

export const schedulePeriodicBackgroundSync =
  async (ownerId) => {

    if (!isAndroid()) {
      return false;
    }

    const accountId =
      normalizeOwnerId(ownerId);

    if (!accountId) {
      return false;
    }

    return queueOperation(async () => {

      try {

        const result =
          await BackgroundSync.schedulePeriodicSync({

            ownerId: accountId,

          });

        console.info(
          "[BackgroundSync] Periodic recovery scheduled"
        );

        return result?.success === true;

      } catch (error) {

        console.warn(
          "[BackgroundSync] Periodic recovery scheduling failed",
          error?.message
        );

        return false;

      }

    });

  };

