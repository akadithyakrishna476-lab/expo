
import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  getDoc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from "firebase/firestore";
import { db } from "../firebase/firebaseConfig";

/**
 * 1️⃣ Generate same chatId on both sides
 * Logic: uid1 < uid2 ? uid1_uid2 : uid2_uid1
 */
export const getChatId = (id1, id2) => {
  if (!id1 || !id2) return null;
  return id1 < id2 ? `${id1}_${id2}` : `${id2}_${id1}`;
};

/**
 * 2️⃣ Create chat document if not exists
 */
export const getOrCreateChat = async (chatId, facultyId, repId, metadata = {}) => {
  if (!chatId || !facultyId || !repId) return null;

  const chatRef = doc(db, "facultyRepChats", chatId);

  try {
    const chatSnap = await getDoc(chatRef);

    if (!chatSnap.exists()) {
      await setDoc(chatRef, {
        participants: [String(facultyId), String(repId)], // Ensure they are strings
        createdAt: serverTimestamp(),
        lastMessage: "",
        lastUpdated: serverTimestamp(),
        ...metadata
      });
    }
    return chatRef;
  } catch (error) {
    console.error("Error in getOrCreateChat:", error);
    throw error;
  }
};

/**
 * 3️⃣ Real-time listener for messages
 */
export const listenToMessages = (chatId, onUpdate) => {
  if (!chatId) return () => { };

  const messagesRef = collection(db, "facultyRepChats", chatId, "messages");
  const q = query(messagesRef, orderBy("timestamp", "desc"));

  return onSnapshot(q, (snapshot) => {
    const messages = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    onUpdate(messages);
  });
};

/**
 * 4️⃣ Send message: Add to subcollection & update parent
 */
export const sendMessage = async (chatId, senderId, text, facultyId, repId) => {
  if (!chatId || !senderId || !text) throw new Error("Missing message parameters");

  const chatRef = doc(db, "facultyRepChats", chatId);
  const messagesRef = collection(chatRef, "messages");

  // Add message to subcollection
  await addDoc(messagesRef, {
    text: text.trim(),
    senderId,
    timestamp: serverTimestamp(),
  });

  // Calculate who the recipient is to increment their unread count
  const recipientId = senderId === facultyId ? repId : facultyId;

  // Update parent document with last message and increment unread count
  await setDoc(chatRef, {
    lastMessage: text.trim(),
    lastUpdated: serverTimestamp(),
    [`unreadCount_${recipientId}`]: increment(1)
  }, { merge: true });
};

/**
 * 5️⃣ Mark chat as read
 */
export const markChatAsRead = async (chatId, userId) => {
  if (!chatId || !userId) return;
  const chatRef = doc(db, "facultyRepChats", chatId);
  try {
    await setDoc(chatRef, {
      [`unreadCount_${userId}`]: 0
    }, { merge: true });
  } catch (error) {
    console.error("Error marking chat as read:", error);
  }
};

/**
 * Listen to chat list for a specific user
 */
export const listenToChatList = (userId, onUpdate) => {
  if (!userId) return () => { };

  const chatsRef = collection(db, "facultyRepChats");
  const q = query(
    chatsRef,
    where("participants", "array-contains", userId)
  );

  return onSnapshot(q, (snapshot) => {
    const chats = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    onUpdate(chats);
  });
};

/**
 * 6️⃣ Delete message
 */
export const deleteMessage = async (chatId, messageId, type, userId) => {
  if (!chatId || !messageId) return;
  const messageRef = doc(db, "facultyRepChats", chatId, "messages", messageId);

  try {
    if (type === "everyone") {
      await updateDoc(messageRef, {
        text: "This message was deleted",
        isDeleted: true,
        deletedAt: serverTimestamp()
      });
    } else {
      // Delete for me (local hide)
      await updateDoc(messageRef, {
        deletedBy: arrayUnion(userId)
      });
    }
  } catch (error) {
    console.error("Error deleting message:", error);
    throw error;
  }
};

/**
 * 7️⃣ Edit message
 */
export const editMessage = async (chatId, messageId, newText) => {
  if (!chatId || !messageId || !newText) return;
  const messageRef = doc(db, "facultyRepChats", chatId, "messages", messageId);

  try {
    await updateDoc(messageRef, {
      text: newText.trim(),
      isEdited: true,
      editedAt: serverTimestamp()
    });

    // Also update parent chat document's lastMessage for the chat list
    const chatRef = doc(db, "facultyRepChats", chatId);
    await updateDoc(chatRef, {
      lastMessage: newText.trim(),
      lastUpdated: serverTimestamp()
    });
  } catch (error) {
    console.error("Error editing message:", error);
    throw error;
  }
};

export default {
  getChatId,
  getOrCreateChat,
  sendMessage,
  listenToMessages,
  listenToChatList,
  markChatAsRead,
  deleteMessage,
  editMessage
};
