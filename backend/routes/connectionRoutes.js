const express =
  require(
    "express"
  );


const router =
  express.Router();


const {
  protect,
} =
  require(
    "../middleware/authMiddleware"
  );


const {
  sendRequest,
  getIncomingRequests,
  getSentRequests,
  acceptRequest,
  rejectRequest,
  getConnectedUsers,
  blockUser,
  unblockUser,
  getBlockedUsers,
} =
  require(
    "../controllers/connectionController"
  );


router.use(
  protect
);

router.get(
  "/",
  getConnectedUsers
);

router.post(
  "/request/:userId",
  sendRequest
);


router.get(
  "/requests/incoming",
  getIncomingRequests
);


router.get(
  "/requests/sent",
  getSentRequests
);

router.put(
  "/:id/accept",
  acceptRequest
);


router.put(
  "/:id/reject",
  rejectRequest
);

router.get(
  "/blocked",
  getBlockedUsers
);


router.put(
  "/block/:userId",
  blockUser
);


router.delete(
  "/block/:userId",
  unblockUser
);


module.exports =
  router;