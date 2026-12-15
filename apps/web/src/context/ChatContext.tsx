import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { io, type Socket } from "socket.io-client";
import type { ChatRoomListResponse, ChatRoomSummary } from "@maru/shared";
import { apiFetch } from "../lib/api.js";
import { useAuth } from "./AuthContext.js";

interface ChatContextValue {
  socket: Socket | null;
  rooms: ChatRoomSummary[];
  totalUnread: number;
  loadingRooms: boolean;
  refreshRooms: () => Promise<void>;
}

const ChatContext = createContext<ChatContextValue | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [rooms, setRooms] = useState<ChatRoomSummary[]>([]);
  const [totalUnread, setTotalUnread] = useState(0);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const refreshRooms = useCallback(async () => {
    if (!user) return;
    setLoadingRooms(true);
    try {
      const res = await apiFetch<ChatRoomListResponse>("/api/chat/rooms");
      setRooms(res.rooms);
      setTotalUnread(res.totalUnread);
    } catch {
      // Non-fatal on background sync
    } finally {
      setLoadingRooms(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setRooms([]);
      setTotalUnread(0);
      setSocket(null);
      return;
    }

    void refreshRooms();

    const s = io({
      path: "/socket.io",
      withCredentials: true,
      transports: ["websocket", "polling"],
    });

    s.on("chat:room-updated", () => {
      void refreshRooms();
    });

    setSocket(s);

    return () => {
      s.disconnect();
      setSocket(null);
    };
  }, [refreshRooms, user]);

  return (
    <ChatContext.Provider
      value={{
        socket,
        rooms,
        totalUnread,
        loadingRooms,
        refreshRooms,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
}

export function useChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) {
    throw new Error("useChat must be used within ChatProvider");
  }
  return ctx;
}

