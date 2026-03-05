/**
 * CR Chat Screen
 * Real-time 2-way communication between CR and Faculty
 * Features:
 * - Department and year restricted
 * - Auto-scrolling messages
 * - Read receipts
 * - Validation before opening chat
 */

import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { auth } from "../firebase/firebaseConfig";
import {
  ensureFacultyRepChat,
  sendChatMessage,
  subscribeChatMessages,
} from "../utils/facultyRepChatService";

const CRChatScreen = () => {
  const navigation = useNavigation();
  const { facultyId, facultyName } = useLocalSearchParams();

  // State
  const [loading, setLoading] = useState(true);
  const [crData, setCRData] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [chatId, setChatId] = useState(null);
  const [facultyData, setFacultyData] = useState(null);
  const [isAccessDenied, setIsAccessDenied] = useState(false);
  const [denyReason, setDenyReason] = useState("");

  // Refs
  const flatListRef = useRef(null);
  const messagesUnsubRef = useRef(null);
  const isMountedRef = useRef(true);

  // Initialize chat
  useEffect(() => {
    const init = async () => {
      try {
        if (!auth.currentUser) {
          console.error("❌ Not authenticated");
          setIsAccessDenied(true);
          setDenyReason("User not authenticated");
          setLoading(false);
          return;
        }

        if (!facultyId) {
          console.error("❌ Faculty ID not provided");
          setIsAccessDenied(true);
          setDenyReason("Faculty not specified");
          setLoading(false);
          return;
        }

        // Load CR data from AsyncStorage
        const crDataStr = await AsyncStorage.getItem("crData");
        if (!crDataStr) {
          console.error("❌ CR data not found");
          setIsAccessDenied(true);
          setDenyReason("CR session expired");
          setLoading(false);
          return;
        }

        const parsedCRData = JSON.parse(crDataStr);
        setCRData(parsedCRData);
        console.log(`👤 CR logged in:`, parsedCRData);

        // Validate CR is still active
        if (!parsedCRData.isActive) {
          console.error("❌ CR is not active");
          setIsAccessDenied(true);
          setDenyReason("Your CR access has been deactivated");
          setLoading(false);
          return;
        }

        // Get or create dynamic chat
        const chatId = await ensureFacultyRepChat({
          facultyId,
          repId: auth.currentUser.uid,
          department: parsedCRData.departmentId || parsedCRData.departmentName,
          year: parsedCRData.year || parsedCRData.crYear || "",
        });

        if (!chatId) {
          console.error("❌ Could not create/retrieve chat");
          Alert.alert("Error", "Could not open chat");
          setLoading(false);
          return;
        }

        setChatId(chatId);
        console.log(`💬 Chat ID: ${chatId}`);

        // Subscribe to messages
        if (isMountedRef.current) {
          const unsubscribe = subscribeChatMessages(
            chatId,
            (msgs) => {
              if (isMountedRef.current) {
                setMessages(msgs);
              }
            },
          );

          messagesUnsubRef.current = unsubscribe;
        }

        if (isMountedRef.current) {
          setLoading(false);
        }
      } catch (error) {
        console.error("❌ Error initializing chat:", error);
        setIsAccessDenied(true);
        setDenyReason(error.message);
        setLoading(false);
      }
    };

    init();

    return () => {
      isMountedRef.current = false;
      if (messagesUnsubRef.current) {
        messagesUnsubRef.current();
      }
    };
  }, [facultyId]);

  // Auto-scroll to latest message
  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [messages]);

  // Handle sending message
  const handleSendMessage = async () => {
    if (!inputMessage.trim() || !chatId || !crData) return;

    try {
      setSending(true);

      await sendChatMessage({
        chatId,
        senderId: auth.currentUser.uid,
        text: inputMessage,
        senderRole: "rep",
      });

      if (result) {
        setInputMessage("");
      } else {
        Alert.alert("Error", "Failed to send message");
      }
    } catch (error) {
      console.error("❌ Error sending message:", error);
      Alert.alert("Error", "Could not send message");
    } finally {
      setSending(false);
    }
  };

  // Render single message
  const renderMessage = ({ item }) => {
    const isFromCR = item.senderId === auth.currentUser?.uid;

    return (
      <View
        style={[
          styles.messageContainer,
          isFromCR && styles.messageContainerRight,
        ]}
      >
        <View
          style={[styles.messageBubble, isFromCR && styles.messageBubbleRight]}
        >
          {!isFromCR && (
            <Text style={styles.senderName}>
              {item.senderName || "Faculty"}
            </Text>
          )}
          <Text
            style={[styles.messageText, isFromCR && styles.messageTextRight]}
          >
            {item.text}
          </Text>
          <Text
            style={[styles.messageTime, isFromCR && styles.messageTimeRight]}
          >
            {item.timestamp
              ? new Date(
                item.timestamp.toDate?.() || item.timestamp,
              ).toLocaleTimeString("en-US", {
                hour: "2-digit",
                minute: "2-digit",
              })
              : "Sending..."}
          </Text>
          {isFromCR && item.isRead && (
            <Text style={styles.readReceipt}>✓ Read</Text>
          )}
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loaderContainer}>
          <ActivityIndicator size="large" color="#3498db" />
          <Text style={styles.loaderText}>Loading chat...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (isAccessDenied) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backButton}
          >
            <Ionicons name="chevron-back" size={24} color="#2c3e50" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Access Denied</Text>
        </View>

        <View style={styles.deniedContainer}>
          <Ionicons name="lock-closed" size={64} color="#e74c3c" />
          <Text style={styles.deniedTitle}>Cannot Open Chat</Text>
          <Text style={styles.deniedReason}>{denyReason}</Text>

          <TouchableOpacity
            style={styles.backButtonBottom}
            onPress={() => navigation.goBack()}
          >
            <Text style={styles.backButtonText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backButton}
        >
          <Ionicons name="chevron-back" size={24} color="#2c3e50" />
        </TouchableOpacity>

        <View style={styles.headerContent}>
          <Text style={styles.headerTitle}>
            {facultyName || facultyData?.name || "Faculty"}
          </Text>
          <Text style={styles.headerSubtitle}>
            {crData?.departmentName || "Department"} •{" "}
            {crData?.currentYear || ""}
          </Text>
        </View>

        <TouchableOpacity style={styles.infoButton}>
          <Ionicons
            name="information-circle-outline"
            size={24}
            color="#3498db"
          />
        </TouchableOpacity>
      </View>

      {/* Messages List */}
      <FlatList
        ref={flatListRef}
        data={messages}
        renderItem={renderMessage}
        keyExtractor={(item) => item.messageId || `${item.timestamp}`}
        contentContainerStyle={styles.messagesList}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="chatbubbles-outline" size={48} color="#bdc3c7" />
            <Text style={styles.emptyStateText}>No messages yet</Text>
            <Text style={styles.emptyStateSubtext}>
              Start the conversation with {facultyName || "this faculty"}
            </Text>
          </View>
        }
      />

      {/* Input Bar */}
      <View style={styles.inputContainer}>
        <TextInput
          style={styles.input}
          placeholder="Type a message..."
          value={inputMessage}
          onChangeText={setInputMessage}
          multiline
          maxLength={500}
          editable={!sending}
          placeholderTextColor="#bdc3c7"
        />
        <TouchableOpacity
          style={[
            styles.sendButton,
            (!inputMessage.trim() || sending) && styles.sendButtonDisabled,
          ]}
          onPress={handleSendMessage}
          disabled={!inputMessage.trim() || sending}
        >
          <Ionicons
            name={sending ? "hourglass" : "send"}
            size={18}
            color="#ffffff"
          />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8f9fa",
  },
  loaderContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loaderText: {
    marginTop: 12,
    fontSize: 14,
    color: "#7f8c8d",
  },
  header: {
    backgroundColor: "#ffffff",
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#ecf0f1",
  },
  backButton: {
    padding: 8,
    marginRight: 8,
  },
  headerContent: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#2c3e50",
  },
  headerSubtitle: {
    fontSize: 12,
    color: "#7f8c8d",
    marginTop: 2,
  },
  infoButton: {
    padding: 8,
  },
  messagesList: {
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  messageContainer: {
    flexDirection: "row",
    justifyContent: "flex-start",
    marginBottom: 8,
  },
  messageContainerRight: {
    justifyContent: "flex-end",
  },
  messageBubble: {
    maxWidth: "75%",
    backgroundColor: "#ecf0f1",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  messageBubbleRight: {
    backgroundColor: "#3498db",
  },
  senderName: {
    fontSize: 11,
    color: "#7f8c8d",
    marginBottom: 4,
    fontWeight: "600",
  },
  messageText: {
    fontSize: 14,
    color: "#2c3e50",
    lineHeight: 20,
  },
  messageTextRight: {
    color: "#ffffff",
  },
  messageTime: {
    fontSize: 11,
    color: "#95a5a6",
    marginTop: 4,
  },
  messageTimeRight: {
    color: "#ecf0f1",
  },
  readReceipt: {
    fontSize: 10,
    color: "#2ecc71",
    marginTop: 2,
    fontWeight: "600",
  },
  inputContainer: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "flex-end",
    borderTopWidth: 1,
    borderTopColor: "#ecf0f1",
  },
  input: {
    flex: 1,
    backgroundColor: "#f8f9fa",
    borderWidth: 1,
    borderColor: "#ecf0f1",
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginRight: 8,
    fontSize: 14,
    color: "#2c3e50",
    maxHeight: 100,
  },
  sendButton: {
    backgroundColor: "#3498db",
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
  },
  sendButtonDisabled: {
    backgroundColor: "#bdc3c7",
  },
  deniedContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  deniedTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#2c3e50",
    marginTop: 16,
  },
  deniedReason: {
    fontSize: 14,
    color: "#7f8c8d",
    marginTop: 12,
    textAlign: "center",
    lineHeight: 20,
  },
  backButtonBottom: {
    marginTop: 24,
    paddingVertical: 12,
    paddingHorizontal: 24,
    backgroundColor: "#3498db",
    borderRadius: 8,
  },
  backButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "600",
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
  },
  emptyStateText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#2c3e50",
    marginTop: 12,
  },
  emptyStateSubtext: {
    fontSize: 13,
    color: "#bdc3c7",
    marginTop: 6,
    textAlign: "center",
  },
});

export default CRChatScreen;
