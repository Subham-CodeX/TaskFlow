import {
  useEffect,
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


export default function ChatPage() {

  const {
    user,
    isOnline,
  } = useAuth();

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

  const ownerId = String(
    user?._id ||
    user?.id ||
    ""
  );


  useEffect(() => {

    setSelectedChatUser(null);

    setSelectedProfile(null);

    setActiveTab("connected");

  }, [ownerId]);


  const resolveContact = (contact) => {

    if (!contact) {
      return null;
    }

    const cached = (cachedContacts || []).find(
      (item) =>
        String(item?.user?._id) ===
        String(contact._id || contact.id)
    );

    return cached?.user || contact;

  };


  const openProfile = (contact) => {

    if (!contact) {
      return;
    }

    setSelectedProfile(contact);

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

    console.log(
      "💬 Opening chat with:",
      selectedUser
    );

    // Close the profile before opening chat.

    setSelectedProfile(null);

    setSelectedChatUser(selectedUser);

  };


  const closeChat = () => {

    setSelectedChatUser(null);

    setSelectedProfile(null);

  };


  const handleTabChange = (tab) => {

    // Prevent opening server-dependent
    // connection tabs while offline.

    if (!isOnline && tab !== "connected") {

      return;

    }

    // Close the active profile.

    setSelectedProfile(null);

    // Close the active conversation.

    setSelectedChatUser(null);

    // Change the active sidebar tab.

    setActiveTab(tab);

  };


  const renderContent = () => {

    if (selectedProfile) {

      return (

        <ChatUserProfile

          user={
            resolveContact(selectedProfile)
          }

          isOnline={isOnline}

          onBack={closeProfile}

          onOpenChat={openChat}

        />

      );

    }

    if (selectedChatUser) {

      return (

        <ChatWindow

          user={user}

          selectedUser={
            resolveContact(selectedChatUser)
          }

          onBack={closeChat}

          onOpenProfile={openProfile}

        />

      );

    }

    switch (activeTab) {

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

      case "connected":

      default:

        return (

          <ConnectedUsers

            onOpenChat={openChat}

            onOpenProfile={openProfile}

          />

        );

    }

  };


  if (!user) {

    return (

      <div className="chat-page">

        <div className="chat-empty-state">

          Loading user...

        </div>

      </div>

    );

  }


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

          activeTab={activeTab}

          setActiveTab={handleTabChange}

        />

        <div className="chat-content">

          {renderContent()}

        </div>

      </div>

    </div>

  );

}
