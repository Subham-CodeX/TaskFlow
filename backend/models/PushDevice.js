const mongoose = require("mongoose");

const pushDeviceSchema =
  new mongoose.Schema(
    {
      userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      token: {
        type: String,
        required: true,
        unique: true,
        select: false,
      },

      platform: {
        type: String,
        enum: ["android"],
        default: "android",
      },

      enabled: {
        type: Boolean,
        default: true,
      },

      lastSeenAt: {
        type: Date,
        default: Date.now,
      },

      expiresAt: {
        type: Date,
        required: true,
      },
    },

    {
      timestamps: true,
    }
  );

pushDeviceSchema.index(
  {
    userId: 1,
    enabled: 1,
  }
);

pushDeviceSchema.index(
  {
    expiresAt: 1,
  },
  {
    expireAfterSeconds: 0,
  }
);

module.exports = mongoose.model(
  "PushDevice",
  pushDeviceSchema
);
