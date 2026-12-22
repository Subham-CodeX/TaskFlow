const express = require("express");

const router =
  express.Router();

const {
  getMessages,
  createMessage,
} = require(
  "../controllers/messageController"
);

const {
  protect,
} = require(
  "../middleware/authMiddleware"
);

router.use(protect);


router.get(
  "/:userId",
  getMessages
);


router.post(
  "/:userId",
  createMessage
);

module.exports =
  router;