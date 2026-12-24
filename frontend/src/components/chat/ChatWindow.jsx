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
  getChatMessages,
} from "../../services/messageApi";

import { createRecoveryQueue } from "../../services/chatRecovery";

import ChatStorage from
  "../../services/chatStorage/chatStorage";

import {
  subscribeChatUpdates,
  requestChatRecovery,
} from "../../services/chatSyncManager";

import CachedAvatar from "./CachedAvatar";
import useUserPresence from
  "../../hooks/useUserPresence";

import {
  setActiveConversation,
} from "../../services/activeConversation";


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

    replyTo: message?.replyTo ?? null,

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

      replyTo: message.replyTo ?? existing.replyTo ?? null,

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


export default function ChatWindow({
  user,
  selectedUser,
  onBack,
  onOpenProfile,
}) {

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

  const [replyTo, setReplyTo] = useState(null);
  const [highlightedMessage, setHighlightedMessage] = useState(null);
  const highlightTimerRef = useRef(null);
  const messageElementsRef = useRef(new Map());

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
  
  const sendingRef = useRef(false);

  const [
    socketConnected,
    setSocketConnected,
  ] =
    useState(
      isSocketConnected()
    );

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
    setReplyTo(null);
    setHighlightedMessage(null);
    clearTimeout(highlightTimerRef.current);
    return () => clearTimeout(highlightTimerRef.current);
  }, [currentUserIdString, selectedUserIdString]);

  const selectedName =
    selectedUser?.name ||
    selectedUser?.email ||
    "Chat";


  // const selectedInitial =
  //   selectedName
  //     .charAt(0)
  //     .toUpperCase();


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


  useEffect(() => {
    if (!currentUserIdString || !selectedUserIdString) return;

    let cancelled = false;

    const unsubscribe = subscribeChatUpdates(async (event) => {
      if (
        cancelled ||
        event.ownerId !== currentUserIdString ||
        event.otherUserId !== selectedUserIdString
      ) return;

      try {
        if (event.type === "message") {
          setMessages(previous => mergeMessages(previous, event.messages || []));
          const history = historyRef.current;
          if (history && history.scrollHeight - history.scrollTop - history.clientHeight < 180) {
            scrollToBottom();
          }
          return;
        }

        if (event.type === "conversation-synced") {
          const page = await ChatStorage.getMessagePage(
            currentUserIdString,
            selectedUserIdString
          );
          if (cancelled) return;

          const localMessages = page.messages;
          const visible = visibleMessagesRef.current;
          const keys = new Set(visible.map(getMessageKey));
          const overlap = localMessages.some(message => keys.has(getMessageKey(message)));

          if (!pageRef.current || (!overlap && localMessages.length)) {
            pageRef.current = page.before;
            localExhaustedRef.current = !page.hasMore;
            remoteBeforeRef.current = null;
            remoteExhaustedRef.current = false;
            setHasOlder(page.hasMore || !remoteExhaustedRef.current);
            setMessages(previous => mergeMessages(
              localMessages,
              previous.filter(message => !message.messageId)
            ));
          } else {
            setMessages(previous => {
              const existing = new Set(previous.map(getMessageKey));
              const relevantChanges = (event.messages || []).filter(
                message => existing.has(getMessageKey(message))
              );
              return mergeMessages(previous, [...localMessages, ...relevantChanges]);
            });
          }
        }
      } catch (error) {
        console.error("[ChatWindow] UI synchronization failed:", error);
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [currentUserIdString, selectedUserIdString, scrollToBottom]);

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

    const generation = generationRef.current;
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

          if (generation === generationRef.current) {
            setMessages((previous) =>
              mergeMessages(previous, [readMessage])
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
  ]);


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


  const handleReply = (rawMessage) => {
    const message = normalizeMessage(rawMessage);
    if (!message.messageId && !message.clientMessageId) return;
    const isMe = message.senderId === currentUserIdString;
    setReplyTo({
      messageId: message.messageId || null,
      clientMessageId: message.clientMessageId || null,
      senderId: message.senderId,
      senderName: isMe ? "You" : selectedUser?.name || selectedUser?.email || "User",
      text: message.text,
    });
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleQuotedMessageClick = (reference) => {
    if (!reference) return;
    const originalMessage = visibleMessagesRef.current.find(
      (message) =>
        (reference.messageId && message.messageId === reference.messageId) ||
        (reference.clientMessageId && message.clientMessageId === reference.clientMessageId)
    );
    if (!originalMessage) {
      console.info("[ChatWindow] Load older messages to locate reply");
      return;
    }
    const key = getMessageKey(originalMessage);
    const element = messageElementsRef.current.get(key);
    if (!element) return;
    element.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMessage(key);
    clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setHighlightedMessage(null), 1800);
  };

  const sendMessage = async () => {
    const text = input.trim();

    if (
      !text ||
      !currentUserIdString ||
      !selectedUserIdString ||
      sendingRef.current
    ) {
      return;
    }

    const generation = generationRef.current;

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

      // Only update the currently active conversation.
      if (generation === generationRef.current) {
        setMessages((previous) =>
          mergeMessages(previous, [localMessage])
        );

        setInput("");
        setReplyTo(null);
      }

      // Preserve centralized message recovery.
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


  const renderAvatar = () => (
    <CachedAvatar
      user={selectedUser}
      className="chat-user-avatar"
      showPresence={true}
    />
  );


  return (

    <section
      className="
        real-chat-window
      "
    >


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


          <div
            className="
              chat-user-info
            "
          >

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
                presenceAvailable && contactOnline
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

                <SwipeableMessage
                  key={getMessageKey(message)}
                  onReply={() => handleReply(message)}
                >
                  <div
                    ref={(element) => {
                      const key = getMessageKey(message);
                      if (element) messageElementsRef.current.set(key, element);
                      else messageElementsRef.current.delete(key);
                    }}
                    className={`chat-message-row ${isMe ? "sent" : "received"}`}
                  >
                    <div
                      className={`chat-message-bubble ${isMe ? "sent" : "received"}`}
                      style={highlightedMessage === getMessageKey(message) ? {
                        outline: "2px solid #10b981",
                        boxShadow: "0 0 12px rgba(16,185,129,0.35)",
                      } : undefined}
                    >
                      {message.replyTo && (
                        <QuotedMessage
                          replyTo={{
                            ...message.replyTo,
                            senderName: String(message.replyTo.senderId) === currentUserIdString
                              ? "You" : message.replyTo.senderName,
                          }}
                          onClick={handleQuotedMessageClick}
                        />
                      )}
                      <div className="chat-message-text">{message.text}</div>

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
                </SwipeableMessage>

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

      <AnimatePresence initial={false}>
        {replyTo && (
          <ReplyPreview
            key="reply-preview"
            replyTo={replyTo}
            onCancel={() => setReplyTo(null)}
          />
        )}
      </AnimatePresence>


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