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
const pendingScheduleRequests = new Map();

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

  if (
    !isAndroid() ||
    !accountId
  ) {
    return Promise.resolve(false);
  }

  const existingRequest =
    pendingScheduleRequests.get(
      accountId
    );

  if (existingRequest) {

    existingRequest.requestedAgain = true;

    return existingRequest.promise;
  }

  const request = {
    requestedAgain: false,
    promise: null,
  };

  request.promise = (async () => {

    let success = true;

    do {

      request.requestedAgain = false;

      const scheduled =
        await runSchedulingOperation(

          () =>
            ProductivitySync.scheduleSync({
              ownerId: accountId,
            }),

          "Coalesced background scheduling accepted"
        );

      success =
        success && scheduled;

      if (!scheduled) {
        break;
      }

    } while (
      request.requestedAgain
    );

    return success;

  })().finally(() => {

    if (
      pendingScheduleRequests.get(
        accountId
      ) === request
    ) {

      pendingScheduleRequests.delete(
        accountId
      );
    }
  });

  pendingScheduleRequests.set(
    accountId,
    request
  );

  return request.promise;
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

  const pendingRequest =
    pendingScheduleRequests.get(
      accountId
    );

  if (pendingRequest) {

    pendingRequest.requestedAgain = false;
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
  () => {

    for (
      const request of
      pendingScheduleRequests.values()
    ) {

      request.requestedAgain = false;
    }

    return runSchedulingOperation(

      () =>
        ProductivitySync.cancelAllSync(),

      "All productivity work cancelled"
    );
  };


const delay = (milliseconds) =>
  new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });


const releaseProductivityLease = async (
  lease
) => {
  if (!lease) {
    return false;
  }

  for (
    let attempt = 0;
    attempt < 3;
    attempt++
  ) {
    try {
      const result =
        await ProductivitySync.releaseSync({
          lease,
        });

      if (result?.released === true) {
        return true;
      }


      return true;

    } catch (error) {
      console.warn(
        "[ProductivitySync] Lock release attempt failed:",

        attempt + 1,

        error?.name || "Error"
      );

      if (attempt < 2) {
        await delay(
          250 * (attempt + 1)
        );
      }
    }
  }

  console.error(
    "[ProductivitySync] Lock release could not be confirmed"
  );

  return false;
};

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
        await releaseProductivityLease(
          lease
        );
      }
    }
  );

  foregroundQueue = result.catch(() => {});

  return result;
};

export const getProductivitySyncStatus =
  async () => {
    if (!isAndroid()) {
      return {
        busy: false,
        source: "NONE",
        heldDurationMs: 0,
      };
    }

    try {
      return await ProductivitySync
        .getSyncStatus();

    } catch (error) {
      console.warn(
        "[ProductivitySync] Status unavailable:",

        error?.name || "Error"
      );

      return null;
    }
  };


export const PRODUCTIVITY_CHANGE_EVENT =
  "taskflow:productivity-data-changed";


export const subscribeProductivityChanges =
  async (listener) => {

    if (
      !isAndroid() ||
      typeof listener !== "function"
    ) {
      return null;
    }

    return ProductivitySync.addListener(

      "productivityDataChanged",

      listener
    );
  };


export const getProductivityChange =
  async (ownerId) => {

    const accountId =
      normalizeOwnerId(ownerId);

    if (
      !isAndroid() ||
      !accountId
    ) {
      return null;
    }

    try {

      const result =
        await ProductivitySync
          .getProductivityChange({

            ownerId: accountId,
          });

      if (
        result?.ownerId !== accountId ||

        typeof result.changeId !== "string"
      ) {
        return null;
      }

      return result;

    } catch (error) {

      console.warn(

        "[ProductivitySync] Change marker unavailable:",

        error?.name || "Error"
      );

      return null;
    }
  };


