
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    FlatList,
    KeyboardAvoidingView,
    Modal,
    Platform,
    SafeAreaView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View
} from "react-native";
import { auth } from "../firebase/firebaseConfig";
import {
    deleteMessage,
    editMessage,
    getChatId,
    getOrCreateChat,
    listenToMessages,
    markChatAsRead,
    sendMessage
} from "../utils/facultyRepChatService";

/**
 * CR Faculty Chat Screen (Professional Version)
 * Follows WhatsApp-style UI and avoids keyboard overlap.
 */
export default function CRFacultyChatScreen() {
    const router = useRouter();
    const { facultyId, facultyName, repId } = useLocalSearchParams();

    const [messages, setMessages] = useState([]);
    const [inputText, setInputText] = useState("");
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);
    const [selectedMessage, setSelectedMessage] = useState(null);
    const [isEditing, setIsEditing] = useState(false);
    const [editingMessageId, setEditingMessageId] = useState(null);

    const currentUserId = auth.currentUser?.uid;
    // Use deterministic sorted ID to prevent duplicate rooms
    const chatId = getChatId(currentUserId, facultyId);

    /**
     * Listen to messages in real-time (Inverted List)
     */
    useEffect(() => {
        if (!chatId) return;

        // 1. Initialize room
        getOrCreateChat(chatId, facultyId, currentUserId, {
            facultyId,
            repId: currentUserId,
            facultyName: facultyName || ""
        }).catch(e => console.error("Error initializing chat room:", e));

        // 2. Start listener
        const unsub = listenToMessages(chatId, (newMessages) => {
            setMessages(newMessages);
            setLoading(false);
        });

        // 3. Mark as read
        markChatAsRead(chatId, currentUserId);

        return () => unsub();
    }, [chatId]);

    /**
     * Send message
     */
    const handleSend = async () => {
        if (!inputText.trim() || sending || !chatId) return;

        const messageToSend = inputText.trim();
        setInputText("");

        setSending(true);
        try {
            if (isEditing && editingMessageId) {
                await editMessage(chatId, editingMessageId, messageToSend);
                setIsEditing(false);
                setEditingMessageId(null);
            } else {
                await sendMessage(
                    chatId,
                    currentUserId,
                    messageToSend,
                    facultyId,
                    currentUserId
                );
            }
        } catch (error) {
            console.error("Error sending message:", error);
            setInputText(messageToSend);
        } finally {
            setSending(false);
        }
    };

    /**
     * Handle Delete
     */
    const handleDeleteOption = (type) => {
        if (!selectedMessage) return;

        if (type === 'everyone') {
            Alert.alert("Delete for everyone?", "This message will be deleted for everyone in this chat.", [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Delete",
                    style: "destructive",
                    onPress: async () => {
                        await deleteMessage(chatId, selectedMessage.id, "everyone", currentUserId);
                        setSelectedMessage(null);
                    }
                }
            ]);
        } else {
            Alert.alert("Delete for me?", "This message will be removed from your view.", [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Delete",
                    style: "destructive",
                    onPress: async () => {
                        await deleteMessage(chatId, selectedMessage.id, "me", currentUserId);
                        setSelectedMessage(null);
                    }
                }
            ]);
        }
    };

    /**
     * Start Edit
     */
    const handleStartEdit = () => {
        if (!selectedMessage) return;
        setEditingMessageId(selectedMessage.id);
        setInputText(selectedMessage.text);
        setIsEditing(true);
        setSelectedMessage(null);
    };

    /**
     * Cancel Edit
     */
    const cancelEdit = () => {
        setIsEditing(false);
        setEditingMessageId(null);
        setInputText("");
    };

    /**
     * Render single message bubble (WhatsApp Style)
     */
    const renderMessage = ({ item }) => {
        // Filter out if deleted for me
        if (item.deletedBy && item.deletedBy.includes(currentUserId)) return null;

        const isMe = item.senderId === currentUserId;
        const isDeleted = item.isDeleted;

        // Format timestamp
        let timeStr = "";
        if (item.timestamp) {
            const date = item.timestamp.toDate ? item.timestamp.toDate() : new Date(item.timestamp.seconds * 1000);
            timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }

        return (
            <TouchableOpacity
                activeOpacity={0.8}
                onLongPress={() => !isDeleted && setSelectedMessage(item)}
                style={[styles.messageRow, isMe ? styles.myMessageRow : styles.otherMessageRow]}
            >
                <View style={[
                    styles.messageBubble,
                    isMe ? styles.myBubble : styles.otherBubble,
                    isDeleted && styles.deletedBubble
                ]}>
                    <Text style={[
                        styles.messageText,
                        isMe ? styles.myMessageText : styles.otherMessageText,
                        isDeleted && styles.deletedText
                    ]}>
                        {item.text}
                    </Text>
                    <View style={styles.timeContainer}>
                        {timeStr ? (
                            <Text style={[styles.timeText, isMe ? styles.myTimeText : styles.otherTimeText]}>
                                {timeStr}
                                {item.isEdited && !isDeleted && (
                                    <Text style={styles.editedLabel}> • edited</Text>
                                )}
                            </Text>
                        ) : null}
                    </View>
                </View>
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <KeyboardAvoidingView
                style={styles.keyboardView}
                behavior={Platform.OS === "ios" ? "padding" : "height"}
                keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 100}
            >
                {/* Header */}
                <View style={styles.header}>
                    <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
                        <Ionicons name="arrow-back" size={24} color="#1f2d3d" />
                    </TouchableOpacity>
                    <View style={styles.headerInfo}>
                        <View style={styles.avatar}>
                            <Text style={styles.avatarText}>{facultyName?.[0]?.toUpperCase()}</Text>
                        </View>
                        <View>
                            <Text style={styles.headerName}>{facultyName}</Text>
                            <Text style={styles.headerStatus}>{isEditing ? "Editing message..." : "Faculty member"}</Text>
                        </View>
                    </View>
                </View>

                {/* Message List (Inverted for better auto-scroll behavior) */}
                <View style={styles.messagesContainer}>
                    {loading ? (
                        <ActivityIndicator size="large" color="#3b82f6" style={styles.loader} />
                    ) : (
                        <FlatList
                            data={messages}
                            renderItem={renderMessage}
                            keyExtractor={(item) => item.id}
                            inverted
                            contentContainerStyle={styles.listContent}
                            keyboardShouldPersistTaps="handled"
                            showsVerticalScrollIndicator={false}
                        />
                    )}
                </View>

                {/* Input Bar (Fixed Bottom) */}
                <View style={[styles.inputArea, isEditing && styles.editingInputArea]}>
                    {isEditing && (
                        <TouchableOpacity onPress={cancelEdit} style={styles.cancelEditBtn}>
                            <Ionicons name="close-circle" size={24} color="#ef4444" />
                        </TouchableOpacity>
                    )}
                    <View style={styles.inputContainer}>
                        <TextInput
                            style={styles.input}
                            placeholder={isEditing ? "Edit message..." : "Type a message..."}
                            placeholderTextColor="#94a3b8"
                            value={inputText}
                            onChangeText={setInputText}
                            multiline
                            maxHeight={120}
                            blurOnSubmit={false}
                        />
                    </View>
                    <TouchableOpacity
                        style={[styles.sendButton, !inputText.trim() && styles.sendButtonDisabled, isEditing && styles.editConfirmBtn]}
                        onPress={handleSend}
                        disabled={!inputText.trim() || sending}
                    >
                        {sending ? (
                            <ActivityIndicator size="small" color="#ffffff" />
                        ) : (
                            <Ionicons name={isEditing ? "checkmark" : "send"} size={20} color="#ffffff" />
                        )}
                    </TouchableOpacity>
                </View>

                {/* Selection Modal */}
                <Modal
                    visible={!!selectedMessage}
                    transparent
                    animationType="fade"
                    onRequestClose={() => setSelectedMessage(null)}
                >
                    <TouchableOpacity
                        style={styles.modalOverlay}
                        activeOpacity={1}
                        onPress={() => setSelectedMessage(null)}
                    >
                        <View style={styles.menuContainer}>
                            <Text style={styles.menuHeader}>Message Options</Text>

                            {selectedMessage?.senderId === currentUserId && (
                                <TouchableOpacity
                                    style={styles.menuOption}
                                    onPress={() => {
                                        handleStartEdit();
                                        setSelectedMessage(null);
                                    }}
                                >
                                    <Ionicons name="create-outline" size={20} color="#1f2d3d" />
                                    <Text style={styles.menuText}>Edit Message</Text>
                                </TouchableOpacity>
                            )}

                            <TouchableOpacity
                                style={styles.menuOption}
                                onPress={() => {
                                    handleDeleteOption("me");
                                }}
                            >
                                <Ionicons name="trash-outline" size={20} color="#ef4444" />
                                <Text style={[styles.menuText, { color: "#ef4444" }]}>Delete for me</Text>
                            </TouchableOpacity>

                            {selectedMessage?.senderId === currentUserId && (
                                <TouchableOpacity
                                    style={styles.menuOption}
                                    onPress={() => {
                                        handleDeleteOption("everyone");
                                    }}
                                >
                                    <Ionicons name="people-outline" size={20} color="#ef4444" />
                                    <Text style={[styles.menuText, { color: "#ef4444" }]}>Delete for everyone</Text>
                                </TouchableOpacity>
                            )}

                            <TouchableOpacity
                                style={[styles.menuOption, styles.menuCancel]}
                                onPress={() => setSelectedMessage(null)}
                            >
                                <Text style={styles.cancelText}>Cancel</Text>
                            </TouchableOpacity>
                        </View>
                    </TouchableOpacity>
                </Modal>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: "#ffffff",
    },
    keyboardView: {
        flex: 1,
        backgroundColor: "#f1f5f9",
    },
    header: {
        flexDirection: "row",
        alignItems: "center",
        paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight + 10 : 12,
        paddingBottom: 12,
        paddingHorizontal: 16,
        backgroundColor: "#ffffff",
        borderBottomWidth: 1,
        borderBottomColor: "#e2e8f0",
    },
    backButton: {
        marginRight: 12,
    },
    headerInfo: {
        flexDirection: "row",
        alignItems: "center",
    },
    avatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: "#3b82f6",
        alignItems: "center",
        justifyContent: "center",
        marginRight: 10,
    },
    avatarText: {
        color: "#ffffff",
        fontSize: 18,
        fontWeight: "700",
    },
    headerName: {
        fontSize: 16,
        fontWeight: "700",
        color: "#1f2d3d",
    },
    headerStatus: {
        fontSize: 12,
        color: "#64748b",
    },
    messagesContainer: {
        flex: 1,
    },
    loader: {
        flex: 1,
        justifyContent: "center",
    },
    listContent: {
        padding: 16,
        paddingBottom: 20,
    },
    messageRow: {
        flexDirection: "row",
        marginVertical: 4,
        width: "100%",
    },
    myMessageRow: {
        justifyContent: "flex-end",
    },
    otherMessageRow: {
        justifyContent: "flex-start",
    },
    messageBubble: {
        maxWidth: "75%",
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 16,
        elevation: 1,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 1,
    },
    myBubble: {
        backgroundColor: "#3b82f6",
        borderBottomRightRadius: 4,
    },
    otherBubble: {
        backgroundColor: "#ffffff",
        borderBottomLeftRadius: 4,
        borderWidth: 1,
        borderColor: "#e2e8f0",
    },
    messageText: {
        fontSize: 15,
        lineHeight: 20,
    },
    myMessageText: {
        color: "#ffffff",
    },
    otherMessageText: {
        color: "#1f2d3d",
    },
    timeText: {
        fontSize: 10,
        marginTop: 4,
        textAlign: "right",
    },
    myTimeText: {
        color: "rgba(255, 255, 255, 0.7)",
    },
    otherTimeText: {
        color: "#94a3b8",
    },
    timeContainer: {
        flexDirection: "row",
        justifyContent: "flex-end",
        alignItems: "center",
        marginTop: 2,
    },
    editedLabel: {
        fontSize: 10,
        fontStyle: "italic",
        opacity: 0.8,
    },
    deletedBubble: {
        backgroundColor: "#f8fafc",
        borderWidth: 1,
        borderColor: "#e2e8f0",
        minWidth: 160,
    },
    deletedText: {
        fontStyle: "italic",
        color: "#94a3b8",
        fontSize: 14,
    },
    inputArea: {
        flexDirection: "row",
        alignItems: "flex-end",
        paddingHorizontal: 12,
        paddingVertical: 10,
        backgroundColor: "#ffffff",
        borderTopWidth: 1,
        borderTopColor: "#e2e8f0",
    },
    inputContainer: {
        flex: 1,
        backgroundColor: "#f8fafc",
        borderRadius: 24,
        borderWidth: 1,
        borderColor: "#e2e8f0",
        paddingHorizontal: 16,
        paddingVertical: 8,
        marginRight: 8,
        maxHeight: 120,
    },
    input: {
        fontSize: 15,
        color: "#1f2d3d",
        paddingTop: 0,
        textAlignVertical: "top",
    },
    sendButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: "#3b82f6",
        alignItems: "center",
        justifyContent: "center",
        marginBottom: 2,
    },
    sendButtonDisabled: {
        backgroundColor: "#cbd5e1",
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: "rgba(0,0,0,0.4)",
        justifyContent: "center",
        alignItems: "center",
        padding: 20,
    },
    menuContainer: {
        width: "85%",
        backgroundColor: "#ffffff",
        borderRadius: 16,
        padding: 16,
        elevation: 5,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 4,
    },
    menuHeader: {
        fontSize: 16,
        fontWeight: "700",
        color: "#1f2d3d",
        marginBottom: 16,
        paddingLeft: 4,
    },
    menuOption: {
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 12,
        paddingHorizontal: 8,
        borderBottomWidth: 1,
        borderBottomColor: "#f1f5f9",
    },
    menuText: {
        fontSize: 15,
        color: "#1f2d3d",
        marginLeft: 12,
        fontWeight: "500",
    },
    menuCancel: {
        borderBottomWidth: 0,
        justifyContent: "center",
        marginTop: 8,
    },
    cancelText: {
        fontSize: 15,
        color: "#64748b",
        fontWeight: "600",
    },
    editingInputArea: {
        backgroundColor: "#fffbeb", // Light yellow for edit mode
        borderTopColor: "#fde68a",
    },
    cancelEditBtn: {
        padding: 8,
        marginRight: 4,
    },
    editConfirmBtn: {
        backgroundColor: "#22c55e", // Green for edit confirm
    },
});
