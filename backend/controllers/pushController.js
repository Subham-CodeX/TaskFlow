const PushDevice =
  require("../models/PushDevice");

const TOKEN_LIFETIME =
  30 * 24 * 60 * 60 * 1000;

const isValidToken = (token) =>
  typeof token === "string" &&
  token.length >= 20 &&
  token.length <= 4096;


exports.registerDevice = async (
  req,
  res
) => {
  try {
    const userId = req.user.id;

    const { token } = req.body;

    if (!isValidToken(token)) {
      return res.status(400).json({
        success: false,
        message: "Invalid device token",
      });
    }

    await PushDevice.findOneAndUpdate(
      {
        token,
      },
      {
        $set: {
          userId,
          platform: "android",
          enabled: true,
          lastSeenAt: new Date(),
          expiresAt: new Date(
            Date.now() + TOKEN_LIFETIME
          ),
        },
      },
      {
        upsert: true,
        returnDocument: "after",
        runValidators: true,
      }
    );

    console.info(
      "[FCM] Android device registered"
    );

    return res.json({
      success: true,
    });

  } catch (error) {
    console.error(
      "[FCM] Device registration failed"
    );

    return res.status(500).json({
      success: false,
      message:
        "Unable to register notification device",
    });
  }
};


exports.unregisterDevice = async (
  req,
  res
) => {
  try {
    const userId = req.user.id;

    const { token } = req.body;

    if (!isValidToken(token)) {
      return res.status(400).json({
        success: false,
        message: "Invalid device token",
      });
    }

    await PushDevice.deleteOne({
      userId,
      token,
    });

    console.info(
      "[FCM] Android device unregistered"
    );

    return res.json({
      success: true,
    });

  } catch {
    return res.status(500).json({
      success: false,
      message:
        "Unable to unregister notification device",
    });
  }
};
