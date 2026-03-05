import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
    ActivityIndicator,
    FlatList,
    KeyboardAvoidingView,
    Platform,
    SafeAreaView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import { auth } from "../firebase/firebaseConfig";
import {
    bootstrapFacultyChats,
    bootstrapRepChats,
    canAccessChat,
    getUserProfile,
    markChatAsSeen,
    sendChatMessage,
    subscribeChatMessages,
    subscribeUnreadByChat,
    subscribeUserChats,
} from "../utils/facultyRepChatService";

const getRoleType = (user) => {
  const role = (user?.role || user?.role_level || "")
    .toString()
    .toLowerCase()
    .trim();
  if (role === "faculty") return "faculty";
  if (
    user?.activeRep === true &&
    (role === "cr" || role === "rep" || user?.isCR || user?.isRepresentative)
  )
    return "rep";
  return "unknown";
};

const formatTimestamp = (value) => {
  if (!value) return "";
  const date = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

const ChatWithRepScreen = () => {
  const navigation = useNavigation();
  const { chatId: routeChatId } = useLocalSearchParams();
  const flatListRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [currentUser, setCurrentUser] = useState(null);
  const [roleType, setRoleType] = useState("unknown");
  const [chats, setChats] = useState([]);
  const [unreadByChat, setUnreadByChat] = useState({});
  const [activeChatId, setActiveChatId] = useState("");
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState("");

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      try {
        const uid = auth.currentUser?.uid;
        if (!uid) {
          if (mounted) {
            setError("Please login again to access chat.");
            setLoading(false);
          }
          return;
        }

        const profile = await getUserProfile(uid);
        if (!profile) {
          if (mounted) {
            setError("User profile not found.");
            setLoading(false);
          }
          return;
        }

        const current = { id: uid, ...profile };
        const role = getRoleType(current);

        if (role === "faculty") {
          await bootstrapFacultyChats(uid);
        } else if (role === "rep") {
          await bootstrapRepChats(uid);
        }

        if (!mounted) return;

        setCurrentUser(current);
        setRoleType(role);
        setLoading(false);
      } catch (e) {
        if (!mounted) return;
        setError("Failed to initialize chat.");
        setLoading(false);
      }
    };

    init();

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!currentUser?.id) return () => {};

    const unsubChats = subscribeUserChats(currentUser.id, (items) => {
      const visible = items.filter((chat) => {
        if (roleType === "faculty") return chat.facultyId === currentUser.id;
        if (roleType === "rep") return chat.repId === currentUser.id;
        return false;
      });
      setChats(visible);
    });

    const unsubUnread = subscribeUnreadByChat(currentUser.id, (counts) => {
      setUnreadByChat(counts || {});
    });

    return () => {
      unsubChats();
      unsubUnread();
    };
  }, [currentUser?.id, roleType]);

  useEffect(() => {
    if (!currentUser?.id || !routeChatId) return;

    const setRouteChat = async () => {
      const allowed = await canAccessChat(currentUser.id, routeChatId);
      if (allowed) {
        setActiveChatId(routeChatId);
      }
    };

    setRouteChat();
  }, [routeChatId, currentUser?.id]);

  useEffect(() => {
    if (!activeChatId) {
      setMessages([]);
      return () => {};
    }

    const unsubMessages = subscribeChatMessages(activeChatId, (items) => {
      setMessages(items);
    });

    return () => {
      unsubMessages();
    };
  }, [activeChatId]);

  useEffect(() => {
    if (!activeChatId || !currentUser?.id || messages.length === 0) return;

    markChatAsSeen(activeChatId, currentUser.id);
  }, [activeChatId, currentUser?.id, messages]);

  useEffect(() => {
    if (messages.length === 0) return;
    setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    }, 30);
  }, [messages]);

  const activeChat = useMemo(
    () => chats.find((item) => item.id === activeChatId) || null,
    [activeChatId, chats],
  );

  const getChatDisplayTitle = (chat) => {
    if (!chat) return "Chat";
    return roleType === "faculty"
      ? chat.repName || "Representative"
      : chat.facultyName || "Faculty";
  };

  const getChatDisplaySubtitle = (chat) => {
    if (!chat) return "";

    if (roleType === "faculty") {
      const yearLabel = chat.year ? `Year ${chat.year}` : "Year";
      const repType = chat.repType || "CR";
      return `${yearLabel} • ${repType}`;
    }

    const subject =
      Array.isArray(chat.subjectNames) && chat.subjectNames.length > 0
        ? chat.subjectNames[0]
        : "Subject";
    const yearLabel = chat.year ? `Year ${chat.year}` : "Year";
    return `${subject} • ${yearLabel}`;
  };

  const handleOpenChat = async (chat) => {
    if (!currentUser?.id || !chat?.id) return;

    const allowed = await canAccessChat(currentUser.id, chat.id);
    if (!allowed) {
      setError("Access denied for this chat.");
      return;
    }

    setError("");
    setActiveChatId(chat.id);
  };

  const handleSendMessage = async () => {
    if (!activeChatId || !currentUser?.id || !inputMessage.trim()) return;

    const content = inputMessage.trim();
    setInputMessage("");

    try {
      await sendChatMessage({
        chatId: activeChatId,
        senderId: currentUser.id,
        text: content,
      });
    } catch (e) {
      setInputMessage(content);
      setError("Failed to send message.");
    }
  };

  const renderChatItem = ({ item }) => {
    const unread = unreadByChat[item.id] || 0;

    return (
      <TouchableOpacity
        style={styles.chatRow}
        onPress={() => handleOpenChat(item)}
      >
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarText}>
            {(getChatDisplayTitle(item)[0] || "C").toUpperCase()}
          </Text>
        </View>

        <View style={styles.chatRowBody}>
          <View style={styles.chatRowTop}>
            <Text style={styles.chatTitle}>{getChatDisplayTitle(item)}</Text>
            <Text style={styles.chatTime}>
              {formatTimestamp(item.lastMessageTime || item.updatedAt)}
            </Text>
          </View>
          <Text style={styles.chatSubtitle}>
            {getChatDisplaySubtitle(item)}
          </Text>
          <Text numberOfLines={1} style={styles.chatLastMessage}>
            {item.lastMessage || "Start conversation"}
          </Text>
        </View>

        {unread > 0 && (
          <View style={styles.unreadBadge}>
            <Text style={styles.unreadBadgeText}>
              {unread > 99 ? "99+" : unread}
            </Text>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  const renderMessage = ({ item }) => {
    const isMine = item.senderId === currentUser?.id;

    return (
      <View
        style={[
          styles.messageContainer,
          isMine ? styles.messageRight : styles.messageLeft,
        ]}
      >
        <View
          style={[
            styles.messageBubble,
            isMine ? styles.messageBubbleRight : styles.messageBubbleLeft,
          ]}
        >
          <Text style={[styles.messageText, isMine && styles.messageTextRight]}>
            {item.text}
          </Text>
          <Text style={[styles.messageTime, isMine && styles.messageTimeRight]}>
            {formatTimestamp(item.timestamp)}
          </Text>
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingWrap}>
        <ActivityIndicator size="large" color="#25d366" />
        <Text style={styles.loadingText}>Loading chats...</Text>
      </SafeAreaView>
    );
  }

  const showingChat = !!activeChat;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        {showingChat ? (
          <TouchableOpacity onPress={() => setActiveChatId("")}>
            <Ionicons name="chevron-back" size={24} color="#1f2d3d" />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={24} color="#1f2d3d" />
          </TouchableOpacity>
        )}

        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle}>
            {showingChat
              ? getChatDisplayTitle(activeChat)
              : "Faculty ↔ Rep Chat"}
          </Text>
          <Text style={styles.headerSubtitle}>
            {showingChat
              ? getChatDisplaySubtitle(activeChat)
              : roleType === "faculty"
                ? "Your linked year reps"
                : "Your teaching faculty"}
          </Text>
        </View>
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {!showingChat ? (
        <FlatList
          data={chats}
          renderItem={renderChatItem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.chatListContainer}
          ListEmptyComponent={
            <Text style={styles.emptyStateText}>
              No chats available for your assigned department/year.
            </Text>
          }
        />
      ) : (
        <KeyboardAvoidingView
          style={styles.chatPane}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={Platform.OS === "ios" ? 100 : 0}
        >
          <FlatList
            ref={flatListRef}
            data={messages}
            renderItem={renderMessage}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.messagesContainer}
          />

          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              value={inputMessage}
              onChangeText={setInputMessage}
              placeholder="Type a message..."
              placeholderTextColor="#94a3b8"
              multiline
              maxLength={1000}
            />
            <TouchableOpacity
              style={[
                styles.sendBtn,
                !inputMessage.trim() && styles.sendBtnDisabled,
              ]}
              disabled={!inputMessage.trim()}
              onPress={handleSendMessage}
            >
              <Ionicons name="send" size={18} color="#ffffff" />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f1f5f9" },
  loadingWrap: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#f1f5f9",
  },
  loadingText: { marginTop: 10, color: "#475569" },
  header: {
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomColor: "#e2e8f0",
    borderBottomWidth: 1,
  },
  headerTextWrap: { marginLeft: 10, flex: 1 },
  headerTitle: { fontSize: 16, fontWeight: "700", color: "#1f2937" },
  headerSubtitle: { fontSize: 12, color: "#64748b", marginTop: 2 },
  errorText: {
    color: "#ef4444",
    fontSize: 12,
    paddingHorizontal: 14,
    paddingTop: 8,
  },
  chatListContainer: { paddingVertical: 8 },
  chatRow: {
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomColor: "#eef2f7",
    borderBottomWidth: 1,
  },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#c7f9d4",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  avatarText: { color: "#0f5132", fontWeight: "700" },
  chatRowBody: { flex: 1 },
  chatRowTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  chatTitle: { fontSize: 14, fontWeight: "700", color: "#1f2937" },
  chatTime: { fontSize: 10, color: "#64748b" },
  chatSubtitle: { fontSize: 11, color: "#64748b", marginTop: 2 },
  chatLastMessage: { fontSize: 12, color: "#334155", marginTop: 3 },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#22c55e",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 5,
    marginLeft: 8,
  },
  unreadBadgeText: { color: "#ffffff", fontSize: 10, fontWeight: "700" },
  emptyStateText: {
    textAlign: "center",
    color: "#64748b",
    marginTop: 24,
    paddingHorizontal: 20,
  },
  chatPane: { flex: 1 },
  messagesContainer: { paddingHorizontal: 10, paddingVertical: 12 },
  messageContainer: { marginBottom: 8, flexDirection: "row" },
  messageLeft: { justifyContent: "flex-start" },
  messageRight: { justifyContent: "flex-end" },
  messageBubble: {
    maxWidth: "82%",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  messageBubbleLeft: { backgroundColor: "#e5e7eb" },
  messageBubbleRight: { backgroundColor: "#25d366" },
  messageText: { color: "#111827", fontSize: 13 },
  messageTextRight: { color: "#ffffff" },
  messageTime: {
    fontSize: 9,
    color: "#6b7280",
    marginTop: 4,
    textAlign: "right",
  },
  messageTimeRight: { color: "#d1fae5" },
  inputWrap: {
    borderTopColor: "#e2e8f0",
    borderTopWidth: 1,
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  input: {
    flex: 1,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
    maxHeight: 100,
    color: "#0f172a",
    fontSize: 13,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#22c55e",
    justifyContent: "center",
    alignItems: "center",
  },
  sendBtnDisabled: {
    backgroundColor: "#94a3b8",
  },
});

export default ChatWithRepScreen;
