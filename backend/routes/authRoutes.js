const express =
  require(
    "express"
  );


const router =
  express.Router();

const {
  register,
  verifyEmail,
  resendEmailOTP,
  login,
  getMe,
  forgotPassword,
  verifyResetOTP,
  resetPassword,
  resendResetOTP,
} =
  require(
    "../controllers/authController"
  );


const {
  protect,
} =
  require(
    "../middleware/authMiddleware"
  );


router.post(
  "/register",
  register
);

router.post(
  "/verify-email",
  verifyEmail
);

router.post(
  "/resend-email-otp",
  resendEmailOTP
);

router.post(
  "/login",
  login
);

router.get(
  "/me",
  protect,
  getMe
);

router.post(
  "/forgot-password",
  forgotPassword
);

router.post(
  "/verify-reset-otp",
  verifyResetOTP
);

router.post(
  "/resend-reset-otp",
  resendResetOTP
);

router.post(
  "/reset-password",
  resetPassword
);


module.exports =
  router;