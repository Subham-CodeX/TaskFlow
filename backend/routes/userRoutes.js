const express =
  require(
    "express"
  );

const router =
  express.Router();

const {
  getProfile,
  updateProfile,
  changePassword,
  uploadProfileImage,
  searchUsers,
} =
  require(
    "../controllers/userController"
  );

const profileUpload =
  require(
    "../middleware/profileUpload"
  );


const {
  protect,
} =
  require(
    "../middleware/authMiddleware"
  );


router.use(
  protect
);

router.get(
  "/search",
  searchUsers
);

router.get(
  "/profile",
  getProfile
);

router.put(
  "/profile",
  updateProfile
);

router.post(
  "/profile/image",
  profileUpload.single(
    "profileImage"
  ),
  uploadProfileImage
);

router.put(
  "/change-password",
  changePassword
);


module.exports =
  router;