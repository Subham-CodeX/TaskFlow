
import {
  useState,
} from "react";

import {
  FaSearch,
  FaInbox,
  FaPaperPlane,
  FaUsers,
  FaBan,
  FaComments,
} from "react-icons/fa";

import {
  useSearchParams,
} from "react-router-dom";

import {
  useAuth,
} from "../context/AuthContext";

import ChatSidebar from
  "../components/chat/ChatSidebar";

import SearchPeople from
  "../components/chat/SearchPeople";

import IncomingRequests from
  "../components/chat/IncomingRequests";

import SentRequests from
  "../components/chat/SentRequests";

import ConnectedUsers from
  "../components/chat/ConnectedUsers";

import BlockedUsers from
  "../components/chat/BlockedUsers";

import ChatWindow from
  "../components/chat/ChatWindow";

import ChatUserProfile from
  "../components/chat/ChatUserProfile";

import useConnectedUsers from
  "../hooks/useConnectedUsers";

import "../styles/chat.css";


const getContactId = (contact) =>
  String(
    contact?._id ||
    contact?.id ||
    ""
  );

export default function ChatPage() {

  const {
    user,
    isOnline,
  } = useAuth();

  const ownerId = getContactId(user);

  if (!user || !ownerId) {

    return (

      <div className="chat-page">

        <div className="chat-empty-state">

          Loading user...

        </div>

      </div>

    );

  }

  return (

    <ChatPageContent

      key={ownerId}

      user={user}

      isOnline={isOnline}

    />

  );

}

function ChatPageContent({
  user,
  isOnline,
}) {

  const [
    searchParams,
    setSearchParams,
  ] = useSearchParams();

  const notificationContactId =
    searchParams.get("contact");

  const [
    activeTab,
    setActiveTab,
  ] = useState("connected");

  const [
    selectedChatUser,
    setSelectedChatUser,
  ] = useState(null);

  const [
    selectedProfile,
    setSelectedProfile,
  ] = useState(null);


  const {
    users: cachedContacts,
  } = useConnectedUsers();

  const notificationContact =
    notificationContactId

      ? (cachedContacts || []).find(
          (item) =>
            getContactId(item?.user) ===
            notificationContactId
        )?.user || null

      : null;


  // Notification navigation takes priority
  // over the previously selected conversation.

  const effectiveChatUser =
    notificationContactId

      ? notificationContact

      : selectedChatUser;


  const effectiveActiveTab =
    notificationContactId

      ? "connected"

      : activeTab;


  const effectiveProfile =
    notificationContactId

      ? null

      : selectedProfile;


  const clearNotificationContact = () => {

    if (!notificationContactId) {
      return;
    }

    setSearchParams(
      (previous) => {

        const next =
          new URLSearchParams(previous);

        next.delete("contact");

        return next;

      },

      {
        replace: true,
      }
    );

  };


  const resolveContact = (contact) => {

    if (!contact) {
      return null;
    }

    const contactId =
      getContactId(contact);

    const cached =
      (cachedContacts || []).find(
        (item) =>
          getContactId(item?.user) ===
          contactId
      );

    return cached?.user || contact;

  };


  const openProfile = (contact) => {

    if (!contact) {
      return;
    }

    // Preserve the current conversation
    // when opening its user profile.

    if (effectiveChatUser) {

      setSelectedChatUser(
        effectiveChatUser
      );

    }

    setActiveTab("connected");

    setSelectedProfile(contact);

    clearNotificationContact();

  };

  const closeProfile = () => {

    setSelectedProfile(null);

  };

  const tabs = [

    {
      id: "search",

      label: "Search People",

      icon: <FaSearch />,
    },

    {
      id: "incoming",

      label: "Incoming Requests",

      icon: <FaInbox />,
    },

    {
      id: "sent",

      label: "Sent Requests",

      icon: <FaPaperPlane />,
    },

    {
      id: "connected",

      label: "Connected Users",

      icon: <FaUsers />,
    },

    {
      id: "blocked",

      label: "Blocked Users",

      icon: <FaBan />,
    },

  ];

  const openChat = (selectedUser) => {

    if (!selectedUser) {
      return;
    }

    setSelectedProfile(null);

    setSelectedChatUser(selectedUser);

    setActiveTab("connected");

    clearNotificationContact();

  };

  const closeChat = () => {

    setSelectedChatUser(null);

    setSelectedProfile(null);

    setActiveTab("connected");

    clearNotificationContact();

  };

  const handleTabChange = (tab) => {

    // Preserve existing offline restrictions.

    if (
      !isOnline &&
      tab !== "connected"
    ) {
      return;
    }

    setSelectedProfile(null);

    setSelectedChatUser(null);

    setActiveTab(tab);

    clearNotificationContact();

  };

  const renderContent = () => {

    if (effectiveProfile) {

      return (

        <ChatUserProfile

          user={
            resolveContact(
              effectiveProfile
            )
          }

          isOnline={isOnline}

          onBack={closeProfile}

          onOpenChat={openChat}

        />

      );

    }

    if (effectiveChatUser) {

      return (

        <ChatWindow

          key={`${
            user?._id || user?.id
          }:${
            effectiveChatUser?._id ||
            effectiveChatUser?.id
          }`}
          
          user={user}

          selectedUser={
            resolveContact(
              effectiveChatUser
            )
          }

          onBack={closeChat}

          onOpenProfile={openProfile}

        />

      );

    }

    if (
      notificationContactId &&
      !notificationContact
    ) {

      return (

        <div className="chat-empty-state">

          <p>

            Waiting for the contact
            to become available...

          </p>

          <button

            type="button"

            onClick={closeChat}

          >

            Back to Connected Users

          </button>

        </div>

      );

    }

    switch (effectiveActiveTab) {

      case "search":

        return (
          <SearchPeople />
        );

      case "incoming":

        return (
          <IncomingRequests />
        );

      case "sent":

        return (
          <SentRequests />
        );

      case "blocked":

        return (
          <BlockedUsers />
        );

      default:

        return (

          <ConnectedUsers

            onOpenChat={openChat}

            onOpenProfile={openProfile}

          />

        );

    }

  };

  return (

    <div className="chat-page">

      <div className="chat-page-header">

        <div>

          <h1>

            <FaComments />

            Chat

          </h1>

          <p>

            Connect with people and
            start secure conversations.

          </p>

        </div>

      </div>

      <div className="chat-layout">

        <ChatSidebar

          tabs={tabs}

          activeTab={effectiveActiveTab}

          setActiveTab={handleTabChange}

        />

        <div className="chat-content">

          {renderContent()}

        </div>

      </div>

    </div>

  );

}
