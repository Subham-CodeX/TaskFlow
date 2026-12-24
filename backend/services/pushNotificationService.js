const PushDevice =
  require("../models/PushDevice");

const {
  getFirebaseMessaging,
} = require("./firebaseAdmin");

const CHANNEL_ID =
  "taskflow_chat_messages_v1";

const INVALID_TOKEN_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);


const notifyNewMessage = async (
  message
) => {
  try {
    const messaging =
      getFirebaseMessaging();

    if (!messaging || !message) {
      return;
    }

    const senderId = String(
      message.senderId || ""
    );

    const receiverId = String(
      message.receiverId || ""
    );

    const messageId = String(
      message.messageId || ""
    );

    if (
      !senderId ||
      !receiverId ||
      !messageId ||
      senderId === receiverId
    ) {
      return;
    }

    const devices =
      await PushDevice.find({
        userId: receiverId,
        enabled: true,
        expiresAt: {
          $gt: new Date(),
        },
      })
        .select("+token")
        .lean();

    if (!devices.length) {
      return;
    }

    // Keep message content private.
    // The actual message is loaded through
    // existing authenticated chat sync.

    const title = "TaskFlow";

    const body =
      "You have a new chat message";

    for (
      let offset = 0;
      offset < devices.length;
      offset += 500
    ) {
      const batch = devices.slice(
        offset,
        offset + 500
      );

      const response =
        await messaging.sendEachForMulticast({
          tokens: batch.map(
            (device) => device.token
          ),

          notification: {
            title,
            body,
          },

          data: {
            type: "chat_message",
            senderId,
            receiverId,
            messageId,
          },

          android: {
            priority: "high",

            ttl: 24 * 60 * 60 * 1000,

            notification: {
              channelId: CHANNEL_ID,

              sound: "default",

              tag: `chat_${messageId}`,

              visibility: "private",

              defaultVibrateTimings: true,
            },
          },
        });

      const invalidDevices = [];

      response.responses.forEach(
        (result, index) => {
          if (
            !result.success &&
            INVALID_TOKEN_CODES.has(
              result.error?.code
            )
          ) {
            invalidDevices.push(
              batch[index]._id
            );
          }
        }
      );

      if (invalidDevices.length) {
        await PushDevice.deleteMany({
          _id: {
            $in: invalidDevices,
          },
          userId: receiverId,
        });
      }

      console.info(
        "[FCM] Push results:",
        {
          accepted: response.successCount,
          failed: response.failureCount,
        }
      );
    }

  } catch (error) {
    console.warn(
      "[FCM] Push delivery failed:",
      error.code || "Unknown error"
    );
  }
};

module.exports = {
  notifyNewMessage,
};
