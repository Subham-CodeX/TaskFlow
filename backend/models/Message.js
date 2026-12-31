const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
  {

    syncSequence: { type: Number, min: 1 },

    messageId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },


    clientMessageId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },


    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },


    receiverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },


    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: 10000,
    },

    replyTo: {
      type: new mongoose.Schema(
        {
          messageId: {
            type: String,
            required: true,
          },

          clientMessageId: {
            type: String,
            default: null,
          },

          senderId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
          },

          senderName: {
            type: String,
            default: "User",
          },

          text: {
            type: String,
            required: true,
            maxlength: 10000,
          },
        },
        {
          _id: false,
        }
      ),

      default: null,
    },
    
    deletedFor: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
        },
      ],

      default: [],
    },

    deletedForEveryone: {
      type: Boolean,
      default: false,
    },

    deletedAt: {
      type: Date,
      default: null,
    },


    status: {
      type: String,
      enum: [
        "pending",
        "sent",
        "delivered",
        "read",
        "failed",
      ],
      default: "sent",
      index: true,
    },


    deliveredAt: {
      type: Date,
      default: null,
    },


    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);


messageSchema.index({
  senderId: 1,
  receiverId: 1,
  createdAt: 1,
});

// Reverse direction is also queried.
messageSchema.index({
  receiverId: 1,
  senderId: 1,
  createdAt: 1,
});


messageSchema.index({
  receiverId: 1,
  createdAt: 1,
});

messageSchema.index({
  senderId: 1,
  createdAt: 1,
});


messageSchema.index({ senderId: 1, receiverId: 1, updatedAt: 1, _id: 1 });
messageSchema.index({ senderId: 1, receiverId: 1, createdAt: 1, _id: 1 });

messageSchema.index({ senderId: 1, receiverId: 1, syncSequence: 1 });

const Message = mongoose.model(
  "Message",
  messageSchema
);

messageSchema.index({ senderId: 1, receiverId: 1, createdAt: -1, messageId: -1 });

module.exports = Message;