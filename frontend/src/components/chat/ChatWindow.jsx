import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { AnimatePresence } from "framer-motion";

import SwipeableMessage from "./SwipeableMessage";
import ReplyPreview from "./ReplyPreview";
import QuotedMessage from "./QuotedMessage";
import SelectableMessage from "./SelectableMessage";
import MessageSelectionHeader from "./MessageSelectionHeader";
import DeleteMessageDialog from "./DeleteMessageDialog";
import CachedAvatar from "./CachedAvatar";

import {
  FaArrowLeft,
  FaPaperPlane,
  FaBan,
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
  getChatMessages,
} from "../../services/messageApi";

import {
  deleteChatMessages,
} from "../../services/chatDeletion";

import {
  createRecoveryQueue,
} from "../../services/chatRecovery";

import ChatStorage from "../../services/chatStorage/chatStorage";

import {
  subscribeChatUpdates,
  requestChatRecovery,
} from "../../services/chatSyncManager";

import useUserPresence from "../../hooks/useUserPresence";

import {
  setActiveConversation,
} from "../../services/activeConversation";


const normalizeMessage = (
  message,
  ownerId = ""
) => {
  const senderId = String(
    message?.senderId ??
    message?.sender_id ??
    ""
  );

  const receiverId = String(
    message?.receiverId ??
    message?.receiver_id ??
    ""
  );

  const deletedForMe =
    message?.deletedForMe === true ||
    message?.deleted_for_me === 1 ||
    (
      Array.isArray(message?.deletedFor) &&
      message.deletedFor.some(
        (id) =>
          String(id) === String(ownerId)
      )
    );

  const deletedForEveryone =
    message?.deletedForEveryone === true ||
    message?.deleted_for_everyone === 1;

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

    senderId,

    receiverId,

    text: deletedForEveryone
      ? ""
      : message?.text ??
        message?.message ??
        "",

    replyTo: deletedForEveryone
      ? null
      : message?.replyTo ?? null,

    deletedForMe,

    deletedForEveryone,

    deletedAt:
      message?.deletedAt ??
      message?.deleted_at ??
      null,

    deletedFor: Array.isArray(message?.deletedFor)
      ? message.deletedFor.map(String)
      : [],

    status:
      message?.status || "sent",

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

const statusPriority = {
  pending: 0,
  failed: 0,
  sent: 1,
  delivered: 2,
  read: 3,
  cancelled: 4,
};

const mergeMessages = (
  current,
  incoming,
  ownerId = ""
) => {
  const map = new Map();

  [...current, ...incoming].forEach(
    (rawMessage) => {
      const message = normalizeMessage(
        rawMessage,
        ownerId
      );

      const key = getMessageKey(message);

      if (!key) return;

      const existing = map.get(key);

      if (!existing) {
        map.set(key, message);
        return;
      }

      const deletedForMe =
        existing.deletedForMe ||
        message.deletedForMe;

      const deletedForEveryone =
        existing.deletedForEveryone ||
        message.deletedForEveryone;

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

        messageId:
          message.messageId ||
          existing.messageId,

        deletedForMe,

        deletedForEveryone,

        deletedFor: [
          ...new Set([
            ...(existing.deletedFor || []),
            ...(message.deletedFor || []),
          ].map(String)),
        ],

        deletedAt:
          existing.deletedAt ||
          message.deletedAt ||
          null,

        status,

        text: deletedForEveryone
          ? ""
          : message.text,

        replyTo: deletedForEveryone
          ? null
          : message.replyTo ??
            existing.replyTo ??
            null,

        createdAt:
          (
            message.messageId
              ? message.createdAt
              : existing.createdAt
          ) || message.createdAt,

        deliveredAt:
          message.deliveredAt ||
          existing.deliveredAt,

        readAt:
          message.readAt ||
          existing.readAt,
      });
    }
  );

  return Array.from(map.values()).sort(
    (a, b) =>
      new Date(a.createdAt).getTime() -
      new Date(b.createdAt).getTime() ||
      String(
        a.messageId || a.clientMessageId
      ).localeCompare(
        String(
          b.messageId || b.clientMessageId
        )
      )
  );
}

export default function ChatWindow({
  user,
  selectedUser,
  onBack,
  onOpenProfile,
}) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [replyTo, setReplyTo] = useState(null);

  const [
    selectedMessageKeys,
    setSelectedMessageKeys,
  ] = useState(() => new Set());

  const [
    deleteDialogOpen,
    setDeleteDialogOpen,
  ] = useState(false);

  const [
    deletingMessages,
    setDeletingMessages,
  ] = useState(false);

  const [
    deletionError,
    setDeletionError,
  ] = useState("");

  const deletingRef = useRef(false);

  const [
    localDeletionMarkers,
    setLocalDeletionMarkers,
  ] = useState(() => new Map());

  const [
    highlightedMessage,
    setHighlightedMessage,
  ] = useState(null);

  const highlightTimerRef = useRef(null);

  const messageElementsRef =
    useRef(new Map());

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);

  const [
    socketConnected,
    setSocketConnected,
  ] = useState(() => isSocketConnected());

  const visibleMessagesRef = useRef([]);
  const historyRef = useRef(null);
  const pageRef = useRef(null);
  const remoteBeforeRef = useRef(null);
  const localExhaustedRef = useRef(false);
  const remoteExhaustedRef = useRef(false);
  const pagingRef = useRef(false);
  const generationRef = useRef(0);
  const anchorRef = useRef(null);
  const [hasOlder, setHasOlder] =
    useState(false);

  const [loadingOlder, setLoadingOlder] =
    useState(false);

  const messagesEndRef = useRef(null);

  const textareaRef = useRef(null);

  const readRequestedRef =
    useRef(new Set());

  const currentUserId =
    user?._id || user?.id;

  const selectedUserId =
    selectedUser?._id || selectedUser?.id;

  const currentUserIdString =
    String(currentUserId || "");

  const selectedUserIdString =
    String(selectedUserId || "");

  const visibleMessages = messages
    .map((message) => {
      const marker =
        localDeletionMarkers.get(
          getMessageKey(message)
        );

      if (!marker) return message;

      const deletedForEveryone =
        message.deletedForEveryone ||
        marker.deletedForEveryone;

      return {
        ...message,

        deletedForMe:
          message.deletedForMe ||
          marker.deletedForMe,

        deletedForEveryone,

        deletedAt:
          marker.deletedAt ||
          message.deletedAt,

        text: deletedForEveryone
          ? ""
          : message.text,

        replyTo: deletedForEveryone
          ? null
          : message.replyTo,
      };
    })
    .filter(
      (message) =>
        !message.deletedForMe &&
        !message.deletedFor?.some(
          (id) =>
            String(id) === currentUserIdString
        )
    );

  const selectedMessages =
    visibleMessages.filter(
      (message) =>
        selectedMessageKeys.has(
          getMessageKey(message)
        )
    );

  const selectedCount =
    selectedMessages.length;

  const selectionMode =
    selectedCount > 0;

  const canDeleteForEveryone =
    selectedCount > 0 &&
    selectedMessages.every(
      (message) =>
        message.senderId === currentUserIdString &&
        !message.deletedForEveryone
    );

  useEffect(() => {
    if (
      !currentUserIdString ||
      !selectedUserIdString
    ) {
      return;
    }

    return setActiveConversation(
      currentUserIdString,
      selectedUserIdString
    );
  }, [
    currentUserIdString,
    selectedUserIdString,
  ]);

  const {
    online: contactOnline,
    available: presenceAvailable,
    label: contactPresenceLabel,
  } = useUserPresence(
    selectedUserIdString
  );

  useEffect(() => {
    clearTimeout(highlightTimerRef.current);

    const resetTimer = setTimeout(() => {
      setReplyTo(null);

      setHighlightedMessage(null);
    }, 0);

    return () => {
      clearTimeout(resetTimer);

      clearTimeout(
        highlightTimerRef.current
      );
    };
  }, [
    currentUserIdString,
    selectedUserIdString,
  ]);

  const selectedName =
    selectedUser?.name ||
    selectedUser?.email ||
    "Chat";


  const scrollToBottom = useCallback(
    (behavior = "smooth") => {
      requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({
          behavior,
          block: "end",
        });
      });
    },
    []
  );

    useEffect(() => {
    const unsubscribe = subscribeSocket(
      (event) => {
        if (
          event.type === "connect" ||
          event.type === "reconnect"
        ) {
          setSocketConnected(true);
        }

        if (
          event.type === "disconnect" ||
          event.type === "connect_error"
        ) {
          setSocketConnected(false);
        }
      }
    );

    const statusTimer = setTimeout(() => {
      setSocketConnected(
        isSocketConnected()
      );
    }, 0);

    return () => {
      clearTimeout(statusTimer);

      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadLocal = async () => {
      // Reset previous conversation state.
      generationRef.current++;

      setSelectedMessageKeys(new Set());
      setDeleteDialogOpen(false);
      setDeletionError("");
      setLocalDeletionMarkers(new Map());
      readRequestedRef.current.clear();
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

      if (
        !currentUserIdString ||
        !selectedUserIdString
      ) {
        setLoading(false);
        return;
      }

      setLoading(true);

      try {
        await ChatStorage.initialize();

        const page =
          await ChatStorage.getMessagePage(
            currentUserIdString,
            selectedUserIdString
          );

        if (cancelled) return;

        pageRef.current = page.before;

        localExhaustedRef.current =
          !page.hasMore;

        setHasOlder(
          page.hasMore ||
          !remoteExhaustedRef.current
        );

        const localMessages = page.messages;

        setMessages((previous) =>
          mergeMessages(
            previous,
            localMessages,
            currentUserIdString
          )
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

  useEffect(() => {
    let cancelled = false;

    const synchronize = async () => {
      if (
        !currentUserIdString ||
        !selectedUserIdString ||
        cancelled
      ) {
        return;
      }

      setSyncing(true);

      try {
        await ChatStorage.initialize();

        console.log(
          "🔄 Starting conversation synchronization",
          {
            currentUserId: currentUserIdString,
            otherUserId: selectedUserIdString,
          }
        );

        const result = await syncChat({
          ownerId: currentUserIdString,
          otherUserId: selectedUserIdString,
        });

        if (cancelled) return;

        console.log(
          "📥 Server synchronization result:",
          result
        );

        const page =
          await ChatStorage.getMessagePage(
            currentUserIdString,
            selectedUserIdString
          );

        if (cancelled) return;

        const localMessages = page.messages;

        const visible =
          visibleMessagesRef.current;

        const keys = new Set(
          visible.map(getMessageKey)
        );

        const overlap = localMessages.some(
          (message) =>
            keys.has(getMessageKey(message))
        );


        if (
          !pageRef.current ||
          (!overlap && localMessages.length)
        ) {
          pageRef.current = page.before;

          localExhaustedRef.current =
            !page.hasMore;

          remoteBeforeRef.current = null;

          remoteExhaustedRef.current = false;

          setHasOlder(true);

          setMessages((previous) =>
            mergeMessages(
              localMessages,
              previous.filter(
                (message) => !message.messageId
              ),
              currentUserIdString
            )
          );
        } else {
          if (
            page.hasMore &&
            !localExhaustedRef.current
          ) {
            setHasOlder(true);
          }

          setMessages((previous) => {
            const existing = new Set(
              previous.map(getMessageKey)
            );

            const relevantChanges =
              (result.messages || []).filter(
                (message) =>
                  existing.has(
                    getMessageKey(message)
                  )
              );

            return mergeMessages(
              previous,
              [
                ...localMessages,
                ...relevantChanges,
              ],
              currentUserIdString
            );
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

    const recovery =
      createRecoveryQueue(synchronize);

    const onVisible = () => {
      if (
        document.visibilityState === "visible"
      ) {
        recovery.request();
      }
    };

    const onResume = () => {
      reconnectSocket();

      recovery.request();
    };

    recovery.request();

    document.addEventListener(
      "visibilitychange",
      onVisible
    );

    window.addEventListener(
      "focus",
      onVisible
    );

    window.addEventListener(
      "online",
      onResume
    );

    window.addEventListener(
      "taskflow:android-resume",
      onResume
    );

    const unsubscribe = subscribeSocket(
      (event) => {
        if (
          event.type === "connect" ||
          event.type === "reconnect"
        ) {
          recovery.request();
        }
      }
    );

    const timer = window.setInterval(
      onVisible,
      60000
    );

    return () => {
      cancelled = true;

      recovery.stop();

      document.removeEventListener(
        "visibilitychange",
        onVisible
      );

      window.removeEventListener(
        "focus",
        onVisible
      );

      window.clearInterval(timer);

      window.removeEventListener(
        "online",
        onResume
      );

      window.removeEventListener(
        "taskflow:android-resume",
        onResume
      );

      unsubscribe();
    };
  }, [
    currentUserIdString,
    selectedUserIdString,
  ]);

  useEffect(() => {
    if (
      !currentUserIdString ||
      !selectedUserIdString
    ) {
      return;
    }

    let cancelled = false;

    const unsubscribe =
      subscribeChatUpdates(async (event) => {
        if (
          cancelled ||
          event.ownerId !== currentUserIdString ||
          event.otherUserId !== selectedUserIdString
        ) {
          return;
        }

        try {
          if (event.type === "message") {
            setMessages((previous) =>
              mergeMessages(
                previous,
                event.messages || [],
                currentUserIdString
              )
            );

            const history = historyRef.current;

            if (
              history &&
              history.scrollHeight -
                history.scrollTop -
                history.clientHeight <
                180
            ) {
              scrollToBottom();
            }

            return;
          }

          if (
            event.type === "conversation-synced"
          ) {
            const page =
              await ChatStorage.getMessagePage(
                currentUserIdString,
                selectedUserIdString
              );

            if (cancelled) return;

            const localMessages =
              page.messages;

            const visible =
              visibleMessagesRef.current;

            const keys = new Set(
              visible.map(getMessageKey)
            );

            const overlap =
              localMessages.some(
                (message) =>
                  keys.has(
                    getMessageKey(message)
                  )
              );

            if (
              !pageRef.current ||
              (!overlap && localMessages.length)
            ) {
              pageRef.current = page.before;

              localExhaustedRef.current =
                !page.hasMore;

              remoteBeforeRef.current = null;

              remoteExhaustedRef.current = false;

              setHasOlder(
                page.hasMore ||
                !remoteExhaustedRef.current
              );

              setMessages((previous) =>
                mergeMessages(
                  localMessages,
                  previous.filter(
                    (message) =>
                      !message.messageId
                  ),
                  currentUserIdString
                )
              );
            } else {
              setMessages((previous) => {
                const existing = new Set(
                  previous.map(getMessageKey)
                );

                const relevantChanges =
                  (event.messages || []).filter(
                    (message) =>
                      existing.has(
                        getMessageKey(message)
                      )
                  );

                return mergeMessages(
                  previous,
                  [
                    ...localMessages,
                    ...relevantChanges,
                  ],
                  currentUserIdString
                );
              });
            }
          }
        } catch (error) {
          console.error(
            "[ChatWindow] UI synchronization failed:",
            error
          );
        }
      });

    return () => {
      cancelled = true;

      unsubscribe();
    };
  }, [
    currentUserIdString,
    selectedUserIdString,
    scrollToBottom,
  ]);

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

    const generation =
      generationRef.current;

    const unreadMessages =
      messages.filter((message) => {
        const normalized =
          normalizeMessage(
            message,
            currentUserIdString
          );

        const marker =
          localDeletionMarkers.get(
            getMessageKey(normalized)
          );

        const isIncoming =
          normalized.senderId ===
            selectedUserIdString &&
          normalized.receiverId ===
            currentUserIdString;

        const messageId =
          normalized.messageId;

        return (
          !normalized.deletedForMe &&

          !normalized.deletedForEveryone &&

          !normalized.deletedFor?.some(
            (id) =>
              String(id) === currentUserIdString
          ) &&

          !marker?.deletedForMe &&

          !marker?.deletedForEveryone &&

          isIncoming &&

          Boolean(messageId) &&

          normalized.status !== "read" &&

          !readRequestedRef.current.has(
            String(messageId)
          )
        );
      });

    unreadMessages.forEach((rawMessage) => {
      const message = normalizeMessage(
        rawMessage,
        currentUserIdString
      );

      const messageId =
        String(message.messageId);

      readRequestedRef.current.add(
        messageId
      );

      socket.timeout(10000).emit(
        "mark_message_read",

        { messageId },

        async (error, response) => {
          if (
            error ||
            !response?.success ||
            !response.message
          ) {
            if (
              generation ===
              generationRef.current
            ) {
              readRequestedRef.current.delete(
                messageId
              );
            }

            return;
          }

          let readMessage = normalizeMessage(
            response.message,
            currentUserIdString
          );

          try {
            const persistedMessage =
              await ChatStorage.saveMessage(
                currentUserIdString,
                readMessage
              );

            if (persistedMessage) {
              readMessage = persistedMessage;
            }
          } catch (error) {
            console.error(
              "Failed to save incoming read status:",
              error
            );
          }

          if (
            generation ===
            generationRef.current
          ) {
            setMessages((previous) =>
              mergeMessages(
                previous,
                [readMessage],
                currentUserIdString
              )
            );
          }
        }
      );
    });
  }, [
     messages,
    socketConnected,
    currentUserIdString,
    selectedUserIdString,
    localDeletionMarkers,
  ]);

  const loadOlder = async () => {
    if (
      pagingRef.current ||
      !hasOlder ||
      loading
    ) {
      return;
    }

    const generation =
      generationRef.current;

    pagingRef.current = true;

    setLoadingOlder(true);

    try {
      let older = [];

      if (
        !localExhaustedRef.current &&
        pageRef.current
      ) {
        const page =
          await ChatStorage.getMessagePage(
            currentUserIdString,
            selectedUserIdString,
            {
              before: pageRef.current,
            }
          );

        if (
          generation !==
          generationRef.current
        ) {
          return;
        }

        pageRef.current = page.before;

        localExhaustedRef.current =
          !page.hasMore;

        older = page.messages;
      } else if (
        !remoteExhaustedRef.current &&
        navigator.onLine
      ) {
        const oldest =
          visibleMessagesRef.current.find(
            (message) => message.messageId
          );

        const boundary =
          remoteBeforeRef.current ||
          (
            oldest
              ? {
                  before: new Date(
                    Date.parse(oldest.createdAt) + 1
                  ).toISOString(),
                }
              : {}
          );

        const page = await getChatMessages(
          selectedUserIdString,
          {
            limit: 50,
            ...boundary,
          }
        );

        if (
          generation !==
          generationRef.current
        ) {
          return;
        }

        const persistedMessages =
          await ChatStorage.saveMessages(
            currentUserIdString,
            page
          );

        if (
          generation !==
          generationRef.current
        ) {
          return;
        }

        if (page.length) {
          remoteBeforeRef.current = {
            before: page[0].createdAt,

            beforeId: page[0].messageId,
          };
        }

        remoteExhaustedRef.current =
          page.length < 50;

        older = persistedMessages.filter(
          Boolean
        );
      }

      if (
        generation !== generationRef.current
      ) {
        return;
      }

      const el = historyRef.current;

      if (el && older.length) {
        anchorRef.current = {
          height: el.scrollHeight,
          top: el.scrollTop,
        };
      }

      setHasOlder(
        !localExhaustedRef.current ||
        !remoteExhaustedRef.current
      );

      if (older.length) {
        setMessages((previous) =>
          mergeMessages(
            previous,
            older,
            currentUserIdString
          )
        );
      }
    } catch (error) {
      console.error(
        "Older history loading failed",
        error
      );
    } finally {
      if (
        generation === generationRef.current
      ) {
        pagingRef.current = false;

        setLoadingOlder(false);
      }
    }
  };

  useLayoutEffect(() => {
    visibleMessagesRef.current = messages;

    const el = historyRef.current;

    if (el && anchorRef.current) {
      el.scrollTop =
        anchorRef.current.top +
        el.scrollHeight -
        anchorRef.current.height;

      anchorRef.current = null;
    } else if (
      el &&
      (
        el.scrollHeight -
          el.scrollTop -
          el.clientHeight <
          180 ||
        messages.length <= 50
      )
    ) {
      scrollToBottom("auto");
    }
  }, [
    messages,
    scrollToBottom,
  ]);

  const clearSelection = useCallback(() => {
    if (deletingRef.current) return;

    setSelectedMessageKeys(new Set());

    setDeleteDialogOpen(false);

    setDeletionError("");
  }, []);

  useEffect(() => {
    if (
      !selectionMode &&
      !deleteDialogOpen
    ) {
      return;
    }

    const handleEscape = (event) => {
      if (
        event.key !== "Escape" ||
        deletingRef.current
      ) {
        return;
      }

      event.preventDefault();

      if (deleteDialogOpen) {
        setDeleteDialogOpen(false);

        setDeletionError("");
      } else {
        clearSelection();
      }
    };

    window.addEventListener(
      "keydown",
      handleEscape
    );

    return () => {
      window.removeEventListener(
        "keydown",
        handleEscape
      );
    };
  }, [
    selectionMode,
    deleteDialogOpen,
    clearSelection,
  ]);

  const toggleMessageSelection = (message) => {
    if (
      deletingRef.current ||
      !message.clientMessageId
    ) {
      return;
    }

    const key = getMessageKey(message);

    if (!key) return;

    setReplyTo(null);

    textareaRef.current?.blur();

    setSelectedMessageKeys((previous) => {
      const next = new Set(previous);

      if (next.has(key)) {
        next.delete(key);
      } else if (next.size < 100) {
        next.add(key);
      }

      return next;
    });
  };

  const openDeleteDialog = () => {
    if (
      selectedCount === 0 ||
      deletingRef.current
    ) {
      return;
    }

    setDeletionError("");

    setDeleteDialogOpen(true);
  };

  const closeDeleteDialog = () => {
    if (deletingRef.current) return;

    setDeleteDialogOpen(false);

    setDeletionError("");
  };

  const handleDeleteSelected = async (mode) => {
    if (
      deletingRef.current ||
      selectedCount === 0
    ) {
      return;
    }

    if (
      mode !== "me" &&
      mode !== "everyone"
    ) {
      return;
    }

    if (
      mode === "everyone" &&
      !canDeleteForEveryone
    ) {
      return;
    }

    const targets = [...selectedMessages];

    const generation =
      generationRef.current;

    deletingRef.current = true;

    setDeletingMessages(true);

    setDeletionError("");

    try {
      const clientMessageIds =
        targets.map(
          (message) =>
            message.clientMessageId
        );

      await deleteChatMessages({
        ownerId: currentUserIdString,

        otherUserId: selectedUserIdString,

        clientMessageIds,

        mode,
      });

      if (
        generation !== generationRef.current
      ) {
        return;
      }

      const deletedAt =
        new Date().toISOString();

      const changes = targets.map((message) => {
        const key = getMessageKey(message);

        const previous =
          localDeletionMarkers.get(key) || {};

        const marker = {
          deletedForMe: Boolean(
            previous.deletedForMe ||
            message.deletedForMe ||
            mode === "me"
          ),

          deletedForEveryone: Boolean(
            previous.deletedForEveryone ||
            message.deletedForEveryone ||
            mode === "everyone"
          ),

          deletedAt:
            previous.deletedAt ||
            message.deletedAt ||
            (
              mode === "everyone"
                ? deletedAt
                : null
            ),
        };

        return {
          ...message,

          ...marker,

          text: marker.deletedForEveryone
            ? ""
            : message.text,

          replyTo: marker.deletedForEveryone
            ? null
            : message.replyTo,

          status:
            marker.deletedForEveryone &&
            ["pending", "failed"].includes(
              message.status
            )
              ? "cancelled"
              : message.status,
        };
      });

      setLocalDeletionMarkers((previous) => {
        const next = new Map(previous);

        changes.forEach((message) => {
          const key = getMessageKey(message);

          const existing = next.get(key) || {};

          next.set(key, {
            deletedForMe: Boolean(
              existing.deletedForMe ||
              message.deletedForMe
            ),

            deletedForEveryone: Boolean(
              existing.deletedForEveryone ||
              message.deletedForEveryone
            ),

            deletedAt:
              existing.deletedAt ||
              message.deletedAt ||
              null,
          });
        });

        return next;
      });

      setMessages((previous) =>
        mergeMessages(
          previous,
          changes,
          currentUserIdString
        )
      );

      setReplyTo(null);

      setSelectedMessageKeys(new Set());

      setDeleteDialogOpen(false);

      console.info(
        `[ChatWindow] Messages deleted locally. Mode: ${mode}. Count: ${targets.length}`
      );
    } catch (error) {
      console.error(
        "[ChatWindow] Local deletion failed:",
        error?.name || "Error"
      );

      if (
        generation === generationRef.current
      ) {
        setDeletionError(
          "Unable to delete messages. Please try again."
        );
      }
    } finally {
      deletingRef.current = false;

      setDeletingMessages(false);
    }
  };

  const handleReply = (rawMessage) => {
    if (
      selectionMode ||
      deletingRef.current ||
      rawMessage.deletedForMe ||
      rawMessage.deletedForEveryone ||
      rawMessage.status === "cancelled"
    ) {
      return;
    }

    const message = normalizeMessage(
      rawMessage,
      currentUserIdString
    );

    if (
      message.deletedForMe ||
      message.deletedForEveryone ||
      (
        !message.messageId &&
        !message.clientMessageId
      )
    ) {
      return;
    }

    const isMe =
      message.senderId ===
      currentUserIdString;

    setReplyTo({
      messageId:
        message.messageId || null,

      clientMessageId:
        message.clientMessageId || null,

      senderId:
        message.senderId,

      senderName: isMe
        ? "You"
        : selectedUser?.name ||
          selectedUser?.email ||
          "User",

      text: message.text,
    });

    requestAnimationFrame(() =>
      textareaRef.current?.focus()
    );
  };

  const handleQuotedMessageClick = (
    reference
  ) => {
    if (
      selectionMode ||
      !reference
    ) {
      return;
    }

    const originalMessage =
      visibleMessages.find(
        (message) =>
          (
            reference.messageId &&
            message.messageId ===
              reference.messageId
          ) ||
          (
            reference.clientMessageId &&
            message.clientMessageId ===
              reference.clientMessageId
          )
      );

    if (!originalMessage) {
      console.info(
        "[ChatWindow] Load older messages to locate reply"
      );

      return;
    }

    const key =
      getMessageKey(originalMessage);

    const element =
      messageElementsRef.current.get(key);

    if (!element) return;

    element.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });

    setHighlightedMessage(key);

    clearTimeout(highlightTimerRef.current);

    highlightTimerRef.current =
      setTimeout(
        () => setHighlightedMessage(null),
        1800
      );
  };

  const sendMessage = async () => {
    if (
      selectionMode ||
      deletingRef.current
    ) {
      return;
    }

    const text = input.trim();

    if (
      !text ||
      !currentUserIdString ||
      !selectedUserIdString ||
      sendingRef.current
    ) {
      return;
    }

    const generation =
      generationRef.current;

    sendingRef.current = true;

    setSending(true);

    try {
      const localMessage =
        await createLocalMessage({
          ownerId: currentUserIdString,

          receiverId: selectedUserIdString,

          text,

          replyTo: replyTo
            ? { ...replyTo }
            : null,
        });

      if (
        generation === generationRef.current
      ) {
        setMessages((previous) =>
          mergeMessages(
            previous,
            [localMessage],
            currentUserIdString
          )
        );

        setInput("");

        setReplyTo(null);
      }

      try {
        await requestChatRecovery();
      } catch (error) {
        console.error(
          "[ChatWindow] Send recovery failed:",
          error
        );
      }
    } catch (error) {
      console.error(
        "[ChatWindow] Could not save local message:",
        error
      );
    } finally {
      sendingRef.current = false;

      setSending(false);
    }
  };

  const handleKeyDown = (event) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey
    ) {
      event.preventDefault();

      sendMessage();
    }
  };

  const getStatus = (message) => {
    if (
      message.senderId !==
      currentUserIdString
    ) {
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

      case "cancelled":
        return "cancelled";

      default:
        return "pending";
    }
  };

  const renderAvatar = () => (
    <CachedAvatar
      user={selectedUser}
      className="chat-user-avatar"
      showPresence={true}
    />
  );

  const getVisibleReply = (reference) => {
    if (!reference) return null;

    const original = messages.find(
      (message) =>
        (
          reference.messageId &&
          message.messageId ===
            reference.messageId
        ) ||
        (
          reference.clientMessageId &&
          message.clientMessageId ===
            reference.clientMessageId
        )
    );

    const marker =
      reference.clientMessageId
        ? localDeletionMarkers.get(
            `client:${reference.clientMessageId}`
          )
        : null;

    if (
      original?.deletedForEveryone ||
      marker?.deletedForEveryone
    ) {
      return {
        ...reference,

        text: "This message was deleted",

        deletedForEveryone: true,
      };
    }

    return reference;
  };

  return (
    <section className="real-chat-window">

      {selectionMode ? (
        <MessageSelectionHeader
          count={selectedCount}
          onCancel={clearSelection}
          onDelete={openDeleteDialog}
          busy={deletingMessages}
        />
      ) : (
        <header className="chat-window-header">
          <div className="chat-header-left">

            {onBack && (
              <button
                type="button"
                className="chat-back-button"
                onClick={onBack}
                aria-label="Back"
              >
                <FaArrowLeft />
              </button>
            )}

            <button
              type="button"
              className="chat-user-avatar-wrapper chat-profile-trigger"
              onClick={() =>
                onOpenProfile?.(selectedUser)
              }
              aria-label="Open contact profile"
            >
              {renderAvatar()}
            </button>

            <div className="chat-user-info">
              <h3>
                <button
                  type="button"
                  className="chat-profile-name-button"
                  onClick={() =>
                    onOpenProfile?.(selectedUser)
                  }
                >
                  {selectedName}
                </button>
              </h3>

              <span
                className={
                  presenceAvailable &&
                  contactOnline
                    ? "chat-online"
                    : "chat-offline"
                }
              >
                {presenceAvailable
                  ? contactPresenceLabel
                  : "Status unavailable"}
              </span>

              {syncing && (
                <span className="chat-sync-status">
                  Syncing messages...
                </span>
              )}
            </div>
          </div>
        </header>
      )}


      <main
        ref={historyRef}
        onScroll={(event) => {
          if (
            event.currentTarget.scrollTop < 40 &&
            hasOlder
          ) {
            loadOlder();
          }
        }}
        className="chat-messages"
      >


        {hasOlder && !loading && (
          <button
            type="button"
            onClick={loadOlder}
            disabled={loadingOlder}
            style={{
              alignSelf: "center",
              margin: "8px auto",
            }}
          >
            {loadingOlder
              ? "Loading older messages..."
              : "Load older messages"}
          </button>
        )}


        {loading ? (
          <div className="chat-empty-state">
            <div className="chat-loading-dot" />

            <span>
              Loading messages...
            </span>
          </div>

        ) : visibleMessages.length === 0 ? (

          <div className="chat-empty-state">
            <div className="chat-empty-icon">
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

          visibleMessages.map((message) => {
            const isMe =
              message.senderId ===
              currentUserIdString;

            const messageKey =
              getMessageKey(message);

            return (
              <SelectableMessage
                key={messageKey}

                selected={
                  selectedMessageKeys.has(
                    messageKey
                  )
                }

                selectionMode={selectionMode}

                disabled={deletingMessages}

                onSelect={() =>
                  toggleMessageSelection(
                    message
                  )
                }
              >
                <SwipeableMessage
                  onReply={() =>
                    handleReply(message)
                  }

                  disabled={
                    selectionMode ||
                    message.deletedForEveryone ||
                    deletingMessages
                  }
                >
                  <div
                    ref={(element) => {
                      if (element) {
                        messageElementsRef.current.set(
                          messageKey,
                          element
                        );
                      } else {
                        messageElementsRef.current.delete(
                          messageKey
                        );
                      }
                    }}

                    className={`chat-message-row ${
                      isMe ? "sent" : "received"
                    }`}
                  >
                    <div
                      className={[
                        "chat-message-bubble",

                        isMe
                          ? "sent"
                          : "received",

                        message.deletedForEveryone
                          ? "deleted-message-bubble"
                          : "",
                      ].join(" ")}

                      style={
                        highlightedMessage ===
                        messageKey
                          ? {
                              outline:
                                "2px solid #10b981",

                              boxShadow:
                                "0 0 12px rgba(16,185,129,0.35)",
                            }
                          : undefined
                      }
                    >


                      {message.replyTo &&
                        !message.deletedForEveryone && (
                          <QuotedMessage
                            replyTo={{
                              ...getVisibleReply(
                                message.replyTo
                              ),

                              senderName:
                                String(
                                  message.replyTo.senderId
                                ) ===
                                currentUserIdString
                                  ? "You"
                                  : message.replyTo.senderName,
                            }}

                            disabled={selectionMode}

                            onClick={
                              handleQuotedMessageClick
                            }
                          />
                        )}


                      {message.deletedForEveryone ? (
                        <div className="deleted-message-content">
                          <FaBan size={13} />

                          <span>
                            {isMe
                              ? "You deleted this message"
                              : "This message was deleted"}
                          </span>
                        </div>
                      ) : (
                        <div className="chat-message-text">
                          {message.text}
                        </div>
                      )}


                      <div className="chat-message-meta">
                        <time>
                          {new Date(
                            message.createdAt
                          ).toLocaleTimeString(
                            [],
                            {
                              hour: "2-digit",
                              minute: "2-digit",
                            }
                          )}
                        </time>

                        {isMe &&
                          !message.deletedForEveryone && (
                            <span
                              className={`chat-message-status status-${getStatus(
                                message
                              )}`}

                              aria-label={{
                                pending: "Sending",
                                sent: "Sent",
                                delivered: "Delivered",
                                read: "Read",
                                failed: "Failed to send",
                                cancelled: "Cancelled",
                              }[getStatus(message)]}
                            >
                              {{
                                pending: "◷",
                                sent: "✓",
                                delivered: "✓✓",
                                read: "✓✓",
                                failed: "!",
                                cancelled: "",
                              }[getStatus(message)]}
                            </span>
                          )}
                      </div>
                    </div>
                  </div>
                </SwipeableMessage>
              </SelectableMessage>
            );
          })
        )}

        <div
          ref={messagesEndRef}
          className="chat-scroll-anchor"
        />
      </main>

      <AnimatePresence initial={false}>
        {replyTo && !selectionMode && (
          <ReplyPreview
            key="reply-preview"

            replyTo={getVisibleReply(replyTo)}

            onCancel={() =>
              setReplyTo(null)
            }
          />
        )}
      </AnimatePresence>

      <footer className="chat-input-area">
        <textarea
          ref={textareaRef}

          value={input}

          disabled={
            selectionMode ||
            deletingMessages
          }

          onChange={(event) =>
            setInput(event.target.value)
          }

          onKeyDown={handleKeyDown}

          placeholder={
            selectionMode
              ? "Messages selected"
              : navigator.onLine
                ? "Type a message..."
                : "Offline — message will be sent when you're back online"
          }

          rows={1}

          aria-label="Message"
        />

        <button
          type="button"

          className="chat-send-button"

          onClick={sendMessage}

          disabled={
            !input.trim() ||
            sending ||
            selectionMode ||
            deletingMessages
          }

          aria-label="Send message"
        >
          <FaPaperPlane />
        </button>
      </footer>


      <AnimatePresence>
        {deleteDialogOpen && (
          <DeleteMessageDialog
            key="delete-message-dialog"

            count={selectedCount}

            canDeleteForEveryone={
              canDeleteForEveryone
            }

            onDelete={
              handleDeleteSelected
            }

            onClose={
              closeDeleteDialog
            }

            busy={
              deletingMessages
            }

            error={
              deletionError
            }
          />
        )}
      </AnimatePresence>
    </section>
  );
}