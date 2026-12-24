const express = require("express");

const router = express.Router();

const {
  protect,
} = require("../middleware/authMiddleware");

const {
  registerDevice,
  unregisterDevice,
} = require("../controllers/pushController");

router.use(protect);

router.post(
  "/register",
  registerDevice
);

router.post(
  "/unregister",
  unregisterDevice
);

module.exports = router;
