const {
  initializeApp,
  getApps,
  cert,
} = require("firebase-admin/app");

const {
  getMessaging,
} = require("firebase-admin/messaging");

let messaging = null;

const getFirebaseMessaging = () => {
  if (process.env.FCM_ENABLED !== "true") {
    return null;
  }

  if (messaging) {
    return messaging;
  }

  try {
    const encoded =
      process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;

    if (!encoded) {
      throw new Error(
        "Firebase service account is missing"
      );
    }

    const serviceAccount = JSON.parse(
      Buffer.from(
        encoded,
        "base64"
      ).toString("utf8")
    );

    const app =
      getApps().find(
        (item) => item.name === "taskflow"
      ) ||
      initializeApp(
        {
          credential: cert(serviceAccount),
        },
        "taskflow"
      );

    messaging = getMessaging(app);

    console.info(
      "[FCM] Firebase Admin initialized"
    );

    return messaging;

  } catch (error) {
    console.error(
      "[FCM] Firebase initialization failed:",
      error.code || "Configuration error"
    );

    return null;
  }
};

module.exports = {
  getFirebaseMessaging,
};
