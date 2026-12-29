import {
  Capacitor,
  registerPlugin,
} from "@capacitor/core";

const ProductivitySync =
  registerPlugin("ProductivitySync");

const isAndroid = () =>
  Capacitor.isNativePlatform() &&
  Capacitor.getPlatform() === "android";

const normalizeOwnerId = (ownerId) => {
  const value = String(ownerId || "");

  return /^[a-fA-F0-9]{24}$/.test(value)
    ? value
    : null;
};

let schedulingQueue = Promise.resolve();
let foregroundQueue = Promise.resolve();


const queueScheduling = (operation) => {
  const result =
    schedulingQueue.then(operation);

  schedulingQueue =
    result.catch(() => {});

  return result;
};

const runSchedulingOperation = (
  operation,
  message
) => {
  if (!isAndroid()) {
    return Promise.resolve(false);
  }

  return queueScheduling(async () => {
    try {
      const result = await operation();

      console.info(
        `[ProductivitySync] ${message}`
      );

      return result?.success === true;

    } catch (error) {
      console.warn(
        `[ProductivitySync] Operation failed: ${
          error?.name || "Error"
        }`
      );

      return false;
    }
  });
};

export const scheduleProductivitySync = (
  ownerId
) => {
  const accountId =
    normalizeOwnerId(ownerId);

  if (!accountId) {
    return Promise.resolve(false);
  }

  return runSchedulingOperation(
    () =>
      ProductivitySync.scheduleSync({
        ownerId: accountId,
      }),

    "Background work scheduled"
  );
};

export const schedulePeriodicProductivitySync = (
  ownerId
) => {
  const accountId =
    normalizeOwnerId(ownerId);

  if (!accountId) {
    return Promise.resolve(false);
  }

  return runSchedulingOperation(
    () =>
      ProductivitySync.schedulePeriodicSync({
        ownerId: accountId,
      }),

    "Periodic recovery scheduled"
  );
};

export const cancelProductivitySync = (
  ownerId
) => {
  const accountId =
    normalizeOwnerId(ownerId);

  if (!accountId) {
    return Promise.resolve(false);
  }

  return runSchedulingOperation(
    () =>
      ProductivitySync.cancelSync({
        ownerId: accountId,
      }),

    "Account work cancelled"
  );
};

export const cancelAllProductivitySync =
  () =>
    runSchedulingOperation(
      () => ProductivitySync.cancelAllSync(),

      "All productivity work cancelled"
    );

const delay = (milliseconds) =>
  new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });

export const withProductivitySyncLock = (
  ownerId,
  operation,
  validateSession
) => {
  if (!isAndroid()) {
    return Promise.resolve().then(operation);
  }

  const result = foregroundQueue.then(
    async () => {
      const accountId =
        normalizeOwnerId(ownerId);

      if (!accountId) {
        throw new Error(
          "Invalid productivity account"
        );
      }

      let lease = null;

      for (let attempt = 0; attempt < 10; attempt++) {
        validateSession();

        const response =
          await ProductivitySync.acquireSync({
            ownerId: accountId,
          });

        if (
          response?.acquired &&
          response.lease
        ) {
          lease = response.lease;

          break;
        }

        await delay(500);
      }

      if (!lease) {
        const error = new Error(
          "Native productivity synchronization busy"
        );

        error.code = "PRODUCTIVITY_SYNC_BUSY";

        throw error;
      }

      try {
        validateSession();

        return await operation();

      } finally {
        try {
          await ProductivitySync.releaseSync({
            lease,
          });

        } catch (error) {
          console.warn(
            "[ProductivitySync] Lock release failed:",
            error?.name || "Error"
          );
        }
      }
    }
  );

  foregroundQueue = result.catch(() => {});

  return result;
};
