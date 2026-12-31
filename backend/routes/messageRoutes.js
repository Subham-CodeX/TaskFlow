const express = require("express");

const router = express.Router();

const {
  getMessages,
  createMessage,
  deleteSelectedMessages,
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

router.post(
  "/:userId/delete",
  deleteSelectedMessages
);

module.exports = router;
