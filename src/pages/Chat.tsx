import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "@/components/AuthContext";
import ChatUI from "../components/ChatUI";
import ChatSidebar from "../../components/Sidebar";

export default function Chat() {
  const { isLoggedIn } = useAuth();
  const [messageCount, setMessageCount] = useState(0);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [sidebarRefreshKey, setSidebarRefreshKey] = useState(0);
  const [newChatKey, setNewChatKey] = useState(0);

  // A topic in the address belongs to the chat it opened, not to other chats
  const [, setSearchParams] = useSearchParams();
  const clearTopic = () => setSearchParams({}, { replace: true });

  // Once the free messages run out ChatUI locks the input and offers sign in,
  // so the last reply stays readable instead of being cut off by a redirect.
  const handleNewMessage = () => {
    setMessageCount(c => c + 1);
    setSidebarRefreshKey(k => k + 1); // picks up the title written after the reply
  };

  useEffect(() => {
    if (!isLoggedIn) setSelectedConversationId(null);
  }, [isLoggedIn]);

  const handleConversationCreated = (id: string) => {
    setSelectedConversationId(id);
    setSidebarRefreshKey(k => k + 1);
  };

  const handleSelect = (id: string) => {
    setSelectedConversationId(id);
    clearTopic();
  };

  const handleNewChat = () => {
    clearTopic();
    setSelectedConversationId(null);
    // Unsaved chats have no id to clear, so start a fresh ChatUI instead
    setNewChatKey(k => k + 1);
  };

  return (
    <div className="h-dvh w-full bg-stone-50 dark:bg-stone-900 text-stone-900 dark:text-stone-100 flex overflow-hidden font-sans">
      <ChatSidebar
        activeConversationId={selectedConversationId}
        onSelectConversation={handleSelect}
        onNewChat={handleNewChat}
        refreshKey={sidebarRefreshKey}
      />
      <div role="main" className="flex-1 flex flex-col overflow-hidden min-w-0">
        <ChatUI
          key={newChatKey}
          onNewMessage={handleNewMessage}
          messageCount={messageCount}
          conversationId={selectedConversationId}
          onConversationCreated={handleConversationCreated}
        />
      </div>
    </div>
  );
}
