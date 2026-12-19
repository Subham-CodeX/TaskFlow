import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  FaArrowLeft,
  FaPaperPlane,
} from "react-icons/fa";

import {
  getSocket,
  isSocketConnected,
  subscribeSocket,
  reconnectSocket,
} from "../../services/socket";

import {
  createLocalMessage,
  syncChat,
} from "../../services/chatSync";

import {
  sendMessageApi,
  getChatMessages,
} from "../../services/messageApi";

import { createRecoveryQueue } from "../../services/chatRecovery";

import ChatStorage from
  "../../services/chatStorage/chatStorage";


// ============================================
// NORMALIZE MESSAGE
// ============================================

const normalizeMessage = (
  message
) => {

  const senderId =
    message?.senderId ??
    message?.sender_id ??
    "";

  const receiverId =
    message?.receiverId ??
    message?.receiver_id ??
    "";

  return {

    id:
      message?.id ??
      message?.messageId ??
      message?.message_id ??
      message?.clientMessageId ??
      message?.client_message_id,

    messageId:
      message?.messageId ??
      message?.message_id ??
      null,

    clientMessageId:
      message?.clientMessageId ??
      message?.client_message_id ??
      null,

    senderId:
      String(senderId),

    receiverId:
      String(receiverId),

    text:
      message?.text ??
      message?.message ??
      "",

    status:
      message?.status ||
      "sent",

    createdAt:
      message?.createdAt ??
      message?.created_at ??
      new Date().toISOString(),

    deliveredAt:
      message?.deliveredAt ??
      message?.delivered_at ??
      null,

    readAt:
      message?.readAt ??
      message?.read_at ??
      null,
  };
};


// ============================================
// MESSAGE KEY
// ============================================

const getMessageKey = (message) => {
  const clientId =
    message?.clientMessageId ??
    message?.client_message_id;

  const serverId =
    message?.messageId ??
    message?.message_id ??
    message?.id;

  return clientId
    ? `client:${clientId}`
    : serverId
      ? `server:${serverId}`
      : null;
};


// ============================================
// MERGE MESSAGES
// ============================================


const statusPriority = {
  pending: 0,
  failed: 0,
  sent: 1,
  delivered: 2,
  read: 3,
};

const mergeMessages = (current, incoming) => {
  const map = new Map();

  [...current, ...incoming].forEach((rawMessage) => {
    const message = normalizeMessage(rawMessage);
    const key = getMessageKey(message);

    if (!key) return;

    const existing = map.get(key);

    if (!existing) {
      map.set(key, message);
      return;
    }

    const existingPriority =
      statusPriority[existing.status] ?? 0;

    const incomingPriority =
      statusPriority[message.status] ?? 0;

    const status =
      incomingPriority >= existingPriority
        ? message.status
        : existing.status;

    map.set(key, {
      ...existing,
      ...message,

      status,

      createdAt:
        (message.messageId ? message.createdAt : existing.createdAt) || message.createdAt,

      deliveredAt:
        message.deliveredAt || existing.deliveredAt,

      readAt:
        message.readAt || existing.readAt,
    });
  });

  return Array.from(map.values()).sort(
    (a, b) =>
      new Date(a.createdAt).getTime() -
      new Date(b.createdAt).getTime() || String(a.messageId || a.clientMessageId).localeCompare(String(b.messageId || b.clientMessageId))
  );
};



// ============================================
// COMPONENT
// ============================================

export default function ChatWindow({
  user,
  selectedUser,
  onBack,
}) {

  // ==========================================
  // STATE
  // ==========================================

  const [
    messages,
    setMessages,
  ] =
    useState([]);

  const [
    input,
    setInput,
  ] =
    useState("");

  const [
    loading,
    setLoading,
  ] =
    useState(true);

  const [
    syncing,
    setSyncing,
  ] =
    useState(false);

  const [
    sending,
    setSending,
  ] =
    useState(false);

  const [
    socketConnected,
    setSocketConnected,
  ] =
    useState(
      isSocketConnected()
    );


  // ==========================================
  // REFS
  // ==========================================

  const visibleMessagesRef = useRef([]);
  const historyRef = useRef(null);
  const pageRef = useRef(null);
  const remoteBeforeRef = useRef(null);
  const localExhaustedRef = useRef(false);
  const remoteExhaustedRef = useRef(false);
  const pagingRef = useRef(false);
  const generationRef = useRef(0);
  const anchorRef = useRef(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const messagesEndRef =
    useRef(null);

  const textareaRef =
    useRef(null);

  // Prevent repeated read-receipt requests while React re-renders.
  const readRequestedRef =
    useRef(new Set());


  // ==========================================
  // USER IDS
  // ==========================================

  const currentUserId =
    user?._id ||
    user?.id;

  const selectedUserId =
    selectedUser?._id ||
    selectedUser?.id;


  const currentUserIdString =
    String(
      currentUserId || ""
    );

  const selectedUserIdString =
    String(
      selectedUserId || ""
    );


  // ==========================================
  // SELECTED USER DISPLAY
  // ==========================================

  const selectedName =
    selectedUser?.name ||
    selectedUser?.email ||
    "Chat";


  const selectedInitial =
    selectedName
      .charAt(0)
      .toUpperCase();


  // ==========================================
  // SCROLL TO BOTTOM
  // ==========================================

  const scrollToBottom =
    useCallback(
      (
        behavior = "smooth"
      ) => {

        requestAnimationFrame(
          () => {

            messagesEndRef
              .current
              ?.scrollIntoView({
                behavior,
                block: "end",
              });

          }
        );

      },
      []
    );


  // ==========================================
  // SOCKET CONNECTION STATE
  // ==========================================

  useEffect(
    () => {

      setSocketConnected(
        isSocketConnected()
      );

      const unsubscribe =
        subscribeSocket(
          (
            event
          ) => {

            if (
              event.type ===
                "connect" ||
              event.type ===
                "reconnect"
            ) {

              setSocketConnected(
                true
              );

            }

            if (
              event.type ===
                "disconnect" ||
              event.type ===
                "connect_error"
            ) {

              setSocketConnected(
                false
              );

            }

          }
        );

      return unsubscribe;

    },
    []
  );


  // ==========================================
  // LOAD LOCAL CHAT
  // ==========================================


useEffect(() => {
  let cancelled = false;

  const loadLocal = async () => {
    if (!currentUserIdString || !selectedUserIdString) {
      setMessages([]);
      setLoading(false);
      return;
    }

    // Clear the previous conversation immediately.
    generationRef.current++;
    visibleMessagesRef.current = [];
    pageRef.current = null;
    remoteBeforeRef.current = null;
    localExhaustedRef.current = false;
    remoteExhaustedRef.current = false;
    pagingRef.current = false;
    anchorRef.current = null;
    setHasOlder(false);
    setLoadingOlder(false);
    setMessages([]);
    setLoading(true);

    try {
      await ChatStorage.initialize();

      const page = await ChatStorage.getMessagePage(
        currentUserIdString,
        selectedUserIdString
      );

      if (cancelled) return;

      pageRef.current = page.before;
      localExhaustedRef.current = !page.hasMore;
      setHasOlder(page.hasMore || !remoteExhaustedRef.current);
      const localMessages = page.messages;
      // Merge instead of replacing messages.
      setMessages((previous) =>
        mergeMessages(previous, localMessages)
      );

    } catch (error) {
      console.error(
        "Local chat loading failed:",
        error
      );
    } finally {
      if (!cancelled) {
        setLoading(false);
      }
    }
  };

  loadLocal();

  return () => {
    cancelled = true;
  };

}, [
  currentUserIdString,
  selectedUserIdString,
]);


// ==========================================
// SERVER SYNC — WEBSITE / ANDROID
// ==========================================

useEffect(() => {
  let cancelled = false;

  const synchronize = async () => {
    if (!currentUserIdString || !selectedUserIdString) {
      return;
    }

    if (cancelled) return;
    setSyncing(true);

    try {
      // Initialize local storage before synchronizing.
      await ChatStorage.initialize();

      console.log("🔄 Starting conversation synchronization", {
        currentUserId: currentUserIdString,
        otherUserId: selectedUserIdString,
      });

      // Fetch server messages regardless of the other user's status.
      const result = await syncChat({
        ownerId: currentUserIdString,
        otherUserId: selectedUserIdString,
      });

      if (cancelled) return;

      console.log(
        "📥 Server synchronization result:",
        result
      );

      // Read only the newest local page after syncing.
      const page = await ChatStorage.getMessagePage(
        currentUserIdString,
        selectedUserIdString
      );

      if (cancelled) return;

      const localMessages = page.messages;
      const visible = visibleMessagesRef.current;
      const keys = new Set(visible.map(getMessageKey));
      const overlap = localMessages.some(message => keys.has(getMessageKey(message)));
      // A large offline burst may exceed one page. Reset to the newest page
      // rather than displaying two disjoint ranges as a continuous history.
      if (!pageRef.current || (!overlap && localMessages.length)) {
        pageRef.current = page.before;
        localExhaustedRef.current = !page.hasMore;
        remoteBeforeRef.current = null;
        remoteExhaustedRef.current = false;
        setHasOlder(true);
        setMessages(previous => mergeMessages(localMessages, previous.filter(message => !message.messageId)));
      } else {
        if (page.hasMore && !localExhaustedRef.current) setHasOlder(true);
        setMessages(previous => {
          const existing = new Set(previous.map(getMessageKey));
          return mergeMessages(previous, [...localMessages, ...result.messages.filter(message => existing.has(getMessageKey(message)))]);
        });
      }

      console.log(
        `✅ Loaded ${localMessages.length} local conversation messages`
      );
    } catch (error) {
      console.error(
        "❌ Conversation synchronization failed:",
        error
      );
    } finally {
      if (!cancelled) {
        setSyncing(false);
      }
    }
  };

  const recovery = createRecoveryQueue(synchronize);
  const onVisible = () => {
    if (document.visibilityState === "visible") recovery.request();
  };
  const onResume = () => {
    reconnectSocket();
    recovery.request();
  };
  recovery.request();
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", onVisible);
  window.addEventListener("online", onResume);
  window.addEventListener("taskflow:android-resume", onResume);
  const unsubscribe = subscribeSocket(event => {
    if (event.type === "connect" || event.type === "reconnect") recovery.request();
  });
  // Lightweight sequence reconciliation, not a history replay after migration.
  const timer = window.setInterval(onVisible, 60000);
  return () => {
    cancelled = true;
    recovery.stop();
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", onVisible);
    window.clearInterval(timer);
    window.removeEventListener("online", onResume);
    window.removeEventListener("taskflow:android-resume", onResume);
    unsubscribe();
  };
}, [
  currentUserIdString,
  selectedUserIdString,
]);


// ==========================================
// RECEIVE MESSAGE — SAVE ALL CONVERSATIONS
// ==========================================

useEffect(() => {
  const socket = getSocket();

  if (!socket || !currentUserIdString) return;

  const handleReceive = async (incoming, acknowledge) => {
    const normalized = normalizeMessage(incoming);

    // Only accept messages addressed to this logged-in user.
    if (normalized.receiverId !== currentUserIdString) {
      return;
    }

    try {
      // IMPORTANT: Save every incoming message, even if its
      // conversation is not currently open.
      await ChatStorage.saveMessage(
        currentUserIdString,
        normalized
      );

      // Acknowledge only after local persistence succeeds.
      acknowledge?.({
        success: true,
        messageId: normalized.messageId,
      });

      // Update the visible chat only if this is the open conversation.
      if (normalized.senderId === selectedUserIdString) {
        setMessages((previous) =>
          mergeMessages(previous, [normalized])
        );

        if (historyRef.current && historyRef.current.scrollHeight - historyRef.current.scrollTop - historyRef.current.clientHeight < 180) scrollToBottom();
      }
    } catch (error) {
      console.error("❌ Failed to persist received message:", error);

      // Do not acknowledge a message that could not be saved.
      acknowledge?.({
        success: false,
        messageId: normalized.messageId,
      });
    }
  };

  socket.on("receive_message", handleReceive);

  return () => {
    socket.off("receive_message", handleReceive);
  };
}, [
  currentUserIdString,
  selectedUserIdString,
  scrollToBottom,
]);


  // ==========================================
  // MESSAGE SENT EVENT
  // ==========================================

  useEffect(
    () => {

      const socket =
        getSocket();


      if (
        !socket ||
        !currentUserId ||
        !selectedUserId
      ) {

        return;

      }


      const handleSent =
        async (
          serverMessage
        ) => {

          const normalized =
            normalizeMessage(
              serverMessage
            );


          const isCurrentConversation =
            (
              normalized.senderId ===
                currentUserIdString &&
              normalized.receiverId ===
                selectedUserIdString
            ) ||
            (
              normalized.senderId ===
                selectedUserIdString &&
              normalized.receiverId ===
                currentUserIdString
            );


          if (
            !isCurrentConversation
          ) {

            return;

          }


          try {

            await ChatStorage.saveMessage(
              currentUserIdString,
              normalized
            );

          } catch (
            error
          ) {

            console.error(
              "❌ Failed to save sent message:",
              error
            );

          }


          setMessages(
            (
              previous
            ) =>
              mergeMessages(
                previous,
                [normalized]
              )
          );


          setSending(false);

          if (historyRef.current && historyRef.current.scrollHeight - historyRef.current.scrollTop - historyRef.current.clientHeight < 180) scrollToBottom();

        };


      socket.on(
        "message_sent",
        handleSent
      );


      return () => {

        socket.off(
          "message_sent",
          handleSent
        );

      };

    },
    [
      currentUserId,
      selectedUserId,
      currentUserIdString,
      selectedUserIdString,
      scrollToBottom,
    ]
  );

  // ==========================================
// MESSAGE DELIVERED EVENT
// ==========================================

useEffect(() => {
  const socket = getSocket();

  if (!socket || !currentUserIdString) return;

  const handleDelivered = async (rawMessage) => {
  const normalized = normalizeMessage(rawMessage);

  if (
    normalized.senderId !== currentUserIdString ||
    normalized.receiverId !== selectedUserIdString ||
    normalized.status !== "delivered"
  ) {
    return;
  }

  try {
    await ChatStorage.saveMessage(
      currentUserIdString,
      normalized
    );

    setMessages((previous) =>
      mergeMessages(previous, [normalized])
    );
  } catch (error) {
    console.error(
      "Delivery status update failed:",
      error
    );
  }
};

  socket.on("message_delivered", handleDelivered);

  return () => {
    socket.off("message_delivered", handleDelivered);
  };
}, [currentUserIdString,
  selectedUserIdString,]);


  // ==========================================
  // MESSAGE READ RECEIPT EVENT
  // ==========================================

  useEffect(() => {
    const socket = getSocket();

    if (!socket || !currentUserIdString || !selectedUserIdString) {
      return;
    }

    const handleMessageRead = async (rawMessage) => {
      const normalized = normalizeMessage(rawMessage);

      // A receipt only affects our outgoing message in this conversation.
      if (
        normalized.senderId !== currentUserIdString ||
        normalized.receiverId !== selectedUserIdString ||
        normalized.status !== "read"
      ) {
        return;
      }

      try {
        await ChatStorage.saveMessage(
          currentUserIdString,
          normalized
        );
      } catch (error) {
        console.error("Failed to save read receipt:", error);
      }

      setMessages((previous) =>
        mergeMessages(previous, [normalized])
      );
    };

    socket.on("message_read", handleMessageRead);

    return () => {
      socket.off("message_read", handleMessageRead);
    };
  }, [
    currentUserIdString,
    selectedUserIdString,
  ]);


  // ==========================================
  // MARK VISIBLE INCOMING MESSAGES AS READ
  // ==========================================

  useEffect(() => {
    const socket = getSocket();

    if (
      !socket ||
      !socket.connected ||
      !currentUserIdString ||
      !selectedUserIdString
    ) {
      return;
    }

    const unreadMessages = messages.filter((message) => {
      const normalized = normalizeMessage(message);
      const isIncoming =
        normalized.senderId === selectedUserIdString &&
        normalized.receiverId === currentUserIdString;
      const messageId = normalized.messageId;

      return (
        isIncoming &&
        Boolean(messageId) &&
        normalized.status !== "read" &&
        !readRequestedRef.current.has(String(messageId))
      );
    });

    unreadMessages.forEach((rawMessage) => {
      const message = normalizeMessage(rawMessage);
      const messageId = String(message.messageId);

      // Record before emitting so rapid renders cannot send duplicates.
      readRequestedRef.current.add(messageId);

      socket.timeout(10000).emit(
        "mark_message_read",
        { messageId },
        async (error, response) => {
          if (error || !response?.success || !response.message) {
            readRequestedRef.current.delete(messageId);
            return;
          }

          const readMessage = normalizeMessage(response.message);

          try {
            await ChatStorage.saveMessage(
              currentUserIdString,
              readMessage
            );
          } catch (error) {
            console.error(
              "Failed to save incoming read status:",
              error
            );
          }

          setMessages((previous) =>
            mergeMessages(previous, [readMessage])
          );
        }
      );
    });
  }, [
    messages,
    socketConnected,
    currentUserIdString,
    selectedUserIdString,
  ]);


// ==========================================
// OFFLINE SERVER MESSAGES
// ==========================================

useEffect(() => {
  const socket = getSocket();

  if (!socket || !currentUserIdString) {
    return;
  }

  const handleOffline = async (offlineMessages, acknowledge) => {
    try {
      if (!Array.isArray(offlineMessages)) {
        acknowledge?.({
          success: false,
          messageIds: [],
        });
        return;
      }

      // Normalize every message received from the server.
      const normalizedMessages = offlineMessages
        .map(normalizeMessage)
        .filter(
          (message) =>
            message.receiverId === currentUserIdString &&
            message.messageId
        );

      // Save ALL conversations to this device first.
      await ChatStorage.saveMessages(
        currentUserIdString,
        normalizedMessages
      );

      // Acknowledge only after every message has been persisted.
      acknowledge?.({
        success: true,
        messageIds: normalizedMessages.map(
          (message) => message.messageId
        ),
      });

      // Display only messages belonging to the open conversation.
      const relevantMessages = normalizedMessages.filter(
        (message) =>
          message.senderId === selectedUserIdString
      );

      if (relevantMessages.length > 0) {
        setMessages((previous) =>
          mergeMessages(previous, relevantMessages)
        );

        if (historyRef.current && historyRef.current.scrollHeight - historyRef.current.scrollTop - historyRef.current.clientHeight < 180) scrollToBottom();
      }

      console.log(
        `✅ Persisted ${normalizedMessages.length} offline messages`
      );
    } catch (error) {
      console.error(
        "❌ Offline message persistence failed:",
        error
      );

      acknowledge?.({
        success: false,
        messageIds: [],
      });
    }
  };

  socket.on("offline_messages", handleOffline);

    // Request offline messages after the listener is registered.
  const requestOfflineMessages = () => {
    if (!socket.connected) return;

    socket.emit(
      "request_offline_messages",
      (response) => {
        console.log(
          "📥 Offline message request:",
          response
        );
      }
    );
  };

  // Handle both cases:
  // 1. Socket was already connected when ChatWindow opened.
  // 2. Socket connects or reconnects after ChatWindow opened.
  socket.on("connect", requestOfflineMessages);

  if (socket.connected) {
    requestOfflineMessages();
  }

  return () => {
    socket.off("offline_messages", handleOffline);
    socket.off("connect", requestOfflineMessages);
  };
}, [
  currentUserIdString,
  selectedUserIdString,
  scrollToBottom,
]);


  // ==========================================
  // AUTO SCROLL
  // ==========================================

  const loadOlder = async () => {
    if (pagingRef.current || !hasOlder || loading) return;
    const generation = generationRef.current;
    pagingRef.current = true;
    setLoadingOlder(true);
    try {
      let older = [];
      if (!localExhaustedRef.current && pageRef.current) {
        const page = await ChatStorage.getMessagePage(currentUserIdString, selectedUserIdString, { before: pageRef.current });
        if (generation !== generationRef.current) return;
        pageRef.current = page.before;
        localExhaustedRef.current = !page.hasMore;
        older = page.messages;
      } else if (!remoteExhaustedRef.current && navigator.onLine) {
        const oldest = visibleMessagesRef.current.find(message => message.messageId);
        // Include the boundary millisecond on the first remote page: local keys
        // and server message IDs can order equal timestamps differently.
        const boundary = remoteBeforeRef.current || (oldest ? { before: new Date(Date.parse(oldest.createdAt) + 1).toISOString() } : {});
        const page = await getChatMessages(selectedUserIdString, { limit: 50, ...boundary });
        if (generation !== generationRef.current) return;
        await ChatStorage.saveMessages(currentUserIdString, page);
        if (generation !== generationRef.current) return;
        if (page.length) remoteBeforeRef.current = { before: page[0].createdAt, beforeId: page[0].messageId };
        remoteExhaustedRef.current = page.length < 50;
        older = page;
      }
      if (generation !== generationRef.current) return;
      const el = historyRef.current;
      if (el && older.length) anchorRef.current = { height: el.scrollHeight, top: el.scrollTop };
      setHasOlder(!localExhaustedRef.current || !remoteExhaustedRef.current);
      if (older.length) setMessages(previous => mergeMessages(previous, older));
    } catch (error) { console.error("Older history loading failed", error); }
    finally { if (generation === generationRef.current) { pagingRef.current = false; setLoadingOlder(false); } }
  };

  useLayoutEffect(() => {
    visibleMessagesRef.current = messages;
    const el = historyRef.current;
    if (el && anchorRef.current) {
      el.scrollTop = anchorRef.current.top + el.scrollHeight - anchorRef.current.height;
      anchorRef.current = null;
    } else if (el && (el.scrollHeight - el.scrollTop - el.clientHeight < 180 || messages.length <= 50)) {
      scrollToBottom("auto");
    }
  }, [messages, scrollToBottom]);

  // ==========================================
  // SEND MESSAGE
  // ==========================================

  const sendMessage =
    async () => {

      const text =
        input.trim();


      if (
        !text ||
        !currentUserId ||
        !selectedUserId
      ) {

        console.warn(
          "⚠️ Cannot send message:",
          {
            text,
            currentUserId,
            selectedUserId,
          }
        );

        return;

      }


      // ======================================
      // SAVE LOCALLY FIRST
      // ======================================

      let localMessage;


      try {

        localMessage =
          await createLocalMessage({
            ownerId:
              currentUserIdString,

            receiverId:
              selectedUserIdString,

            text,
          });


      } catch (
        error
      ) {

        console.error(
          "❌ Could not save local message:",
          error
        );

        return;

      }


      // ======================================
      // SHOW IMMEDIATELY
      // ======================================

      setMessages(
        (
          previous
        ) =>
          mergeMessages(
            previous,
            [localMessage]
          )
      );


      setInput("");

      setSending(true);


      // ======================================
      // TRY SOCKET
      // ======================================

      const socket =
        getSocket();


      if (
        socket &&
        socket.connected
      ) {

        console.log(
          "📡 Sending message through Socket.IO"
        );


        socket.emit(
          "send_message",
          {
            receiverId:
              selectedUserIdString,

            text,

            clientMessageId:
              localMessage.clientMessageId,
          },
          async (
            response
          ) => {

            console.log(
              "📨 Socket send response:",
              response
            );


            if (response?.success && response.message) {
              const serverMessage = normalizeMessage(response.message);

              try {
                await ChatStorage.saveMessage(
                  currentUserIdString,
                  serverMessage
                );
              } catch (error) {
                console.error(
                  "Failed to save socket-confirmed message:",
                  error
                );
              }

              setMessages((previous) =>
                mergeMessages(previous, [serverMessage])
              );

              setSending(false);
              return;
            }


            // ==================================
            // SOCKET FAILED → REST FALLBACK
            // ==================================

            try {

              const serverMessage =
                await sendMessageApi(
                  selectedUserIdString,
                  {
                    text,

                    clientMessageId:
                      localMessage.clientMessageId,
                  }
                );


              if (
                serverMessage
              ) {

                await ChatStorage.updateMessage(
                  currentUserIdString,
                  serverMessage
                );


                setMessages(
                  (
                    previous
                  ) =>
                    mergeMessages(
                      previous,
                      [serverMessage]
                    )
                );


                setSending(false);

              }

            } catch (
              error
            ) {

              console.error(
                "❌ REST fallback failed:",
                error
              );


              // Keep message locally queued.
              setSending(false);

            }

          }
        );


        return;

      }


      // ======================================
      // SOCKET NOT CONNECTED
      // ======================================

      if (
        navigator.onLine
      ) {

        try {

          const serverMessage =
            await sendMessageApi(
              selectedUserIdString,
              {
                text,

                clientMessageId:
                  localMessage.clientMessageId,
              }
            );


          if (
            serverMessage
          ) {

            await ChatStorage.updateMessage(
              currentUserIdString,
              serverMessage
            );


            setMessages(
              (
                previous
              ) =>
                mergeMessages(
                  previous,
                  [serverMessage]
                )
            );

          }

        } catch (
          error
        ) {

          console.error(
            "❌ REST message send failed:",
            error
          );

          // Message remains locally queued.

        } finally {

          setSending(false);

        }

        return;

      }


      // ======================================
      // OFFLINE
      // ======================================

      console.log(
        "📴 Offline — message queued locally"
      );

      setSending(false);

    };


  // ==========================================
  // KEYBOARD
  // ==========================================

  const handleKeyDown =
    (
      event
    ) => {

      if (
        event.key ===
          "Enter" &&
        !event.shiftKey
      ) {

        event.preventDefault();

        sendMessage();

      }

    };


  // ==========================================
  // STATUS
  // ==========================================

  const getStatus = (message) => {
  if (message.senderId !== currentUserIdString) {
    return null;
  }

  switch (message.status) {
    case "read":
      return "read";

    case "delivered":
      return "delivered";

    case "sent":
      return "sent";

    case "failed":
      return "failed";

    default:
      return "pending";
  }
};


  // ==========================================
  // AVATAR
  // ==========================================

  const renderAvatar =
    () => {

      if (
        selectedUser?.profileImage
      ) {

        return (

          <img
            src={
              selectedUser.profileImage
            }
            alt={
              selectedName
            }
            className="chat-user-avatar"
          />

        );

      }


      return (

        <div
          className="
            chat-user-avatar
            chat-user-avatar-placeholder
          "
        >

          {
            selectedInitial
          }

        </div>

      );

    };


  // ==========================================
  // RENDER
  // ==========================================

  return (

    <section
      className="
        real-chat-window
      "
    >

      {/* ======================================
          CHAT HEADER
      ======================================= */}

      <header
        className="
          chat-window-header
        "
      >

        <div
          className="
            chat-header-left
          "
        >

          {onBack && (

            <button
              type="button"
              className="
                chat-back-button
              "
              onClick={
                onBack
              }
              aria-label="Back"
            >

              <FaArrowLeft />

            </button>

          )}


          <div
            className="
              chat-user-avatar-wrapper
            "
          >

            {
              renderAvatar()
            }

          </div>


          <div
            className="
              chat-user-info
            "
          >

            <h3>
              {
                selectedName
              }
            </h3>

            <span
              className={
                socketConnected
                  ? "chat-online"
                  : "chat-offline"
              }
            >

              {syncing
                ? "Syncing..."
                : socketConnected
                ? "Connected"
                : navigator.onLine
                ? "Online"
                : "Offline"}

            </span>

          </div>

        </div>

      </header>


      {/* ======================================
          MESSAGE AREA
      ======================================= */}

      <main
        ref={historyRef}
        onScroll={event => { if (event.currentTarget.scrollTop < 40 && hasOlder) loadOlder(); }}
        className="
          chat-messages
        "
      >

        {hasOlder && !loading && <button type="button" onClick={loadOlder} disabled={loadingOlder} style={{ alignSelf: "center", margin: "8px auto" }}>{loadingOlder ? "Loading older messages..." : "Load older messages"}</button>}
        {loading ? (

          <div
            className="
              chat-empty-state
            "
          >

            <div
              className="
                chat-loading-dot
              "
            />

            <span>
              Loading messages...
            </span>

          </div>

        ) : messages.length === 0 ? (

          <div
            className="
              chat-empty-state
            "
          >

            <div
              className="
                chat-empty-icon
              "
            >
              💬
            </div>

            <strong>
              No messages yet
            </strong>

            <span>
              Start the conversation.
            </span>

          </div>

        ) : (

          messages.map(
            (
              message
            ) => {

              const isMe =
                message.senderId ===
                currentUserIdString;


              return (

                <div
                  key={
                    getMessageKey(
                      message
                    )
                  }
                  className={
                    isMe
                      ? "chat-message-row sent"
                      : "chat-message-row received"
                  }
                >

                  <div
                    className={
                      isMe
                        ? "chat-message-bubble sent"
                        : "chat-message-bubble received"
                    }
                  >

                    <div
                      className="
                        chat-message-text
                      "
                    >
                      {
                        message.text
                      }
                    </div>


                    <div
                      className="
                        chat-message-meta
                      "
                    >

                      <time>
                        {
                          new Date(
                            message.createdAt
                          ).toLocaleTimeString(
                            [],
                            {
                              hour:
                                "2-digit",

                              minute:
                                "2-digit",
                            }
                          )
                        }
                      </time>


                      {isMe && (
                        <span
                          className={`chat-message-status status-${getStatus(message)}`}
                          aria-label={{
                            pending: "Sending",
                            sent: "Sent",
                            delivered: "Delivered",
                            read: "Read",
                            failed: "Failed to send",
                          }[getStatus(message)]}
                        >
                          {{
                            pending: "◷",
                            sent: "✓",
                            delivered: "✓✓",
                            read: "✓✓",
                            failed: "!",
                          }[getStatus(message)]}
                        </span>
                      )}

                    </div>

                  </div>

                </div>

              );

            }
          )

        )}


        <div
          ref={
            messagesEndRef
          }
          className="
            chat-scroll-anchor
          "
        />

      </main>


      {/* ======================================
          INPUT AREA
      ======================================= */}

      <footer
        className="
          chat-input-area
        "
      >

        <textarea
          ref={
            textareaRef
          }
          value={
            input
          }
          onChange={
            (
              event
            ) =>
              setInput(
                event.target.value
              )
          }
          onKeyDown={
            handleKeyDown
          }
          placeholder={
            navigator.onLine
              ? "Type a message..."
              : "Offline — message will be sent when you're back online"
          }
          rows={1}
          aria-label="Message"
        />


        <button
          type="button"
          className="
            chat-send-button
          "
          onClick={
            sendMessage
          }
          disabled={
            !input.trim() ||
            sending
          }
          aria-label="Send message"
        >

          <FaPaperPlane />

        </button>

      </footer>

    </section>

  );

}