
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { doc, getDoc } from "firebase/firestore";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { auth, db } from "../firebase/firebaseConfig";
import { listenToChatList } from "../utils/facultyRepChatService";
import { listenToAssignedFaculty } from "../utils/repFacultyService";

/**
 * CR Faculty List Screen
 * Displays faculty members assigned to the CR's class timetable.
 */
const CRFacultyListScreen = () => {
  const router = useRouter();

  // State
  const [loading, setLoading] = useState(true);
  const [repData, setRepData] = useState(null);
  const [faculties, setFaculties] = useState([]);
  const [filteredFaculties, setFilteredFaculties] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [unreadCounts, setUnreadCounts] = useState({});

  /**
   * Initialize Rep data and listen to assigned faculty
   */
  useFocusEffect(
    useCallback(() => {
      let mounted = true;
      let unsubListener = null;

      const init = async () => {
        try {
          const currentUser = auth.currentUser;
          if (!currentUser) {
            setErrorMsg("Please login to access this feature.");
            setLoading(false);
            return;
          }

          // Fetch rep data to get department and year
          const userDocRef = doc(db, "users", currentUser.uid);
          const userDoc = await getDoc(userDocRef);

          if (!userDoc.exists()) {
            setErrorMsg("User profile not found.");
            setLoading(false);
            return;
          }

          const userData = userDoc.data();
          const deptId = userData.departmentId || userData.department || "";

          // Standardize year for timetable path matching (e.g., "Year 1")
          const rawYear = userData.crYear || userData.year || "";
          let displayYear = "Year 1";
          if (rawYear) {
            const numMatch = rawYear.match(/\d+/);
            if (numMatch) displayYear = `Year ${numMatch[0]}`;
          }

          setRepData({ ...userData, deptId, displayYear });

          // Start listening to assigned faculty from timetable using new service
          unsubListener = listenToAssignedFaculty(
            deptId,
            displayYear,
            (list) => {
              if (mounted) {
                setFaculties(list);
                setFilteredFaculties(list);
                setLoading(false);
              }
            }
          );

        } catch (error) {
          console.error("Error initializing CR Faculty List:", error);
          if (mounted) {
            setErrorMsg("Failed to load assigned faculty.");
            setLoading(false);
          }
        }
      };

      init();

      // Listen to chats for unread counts
      const currentUid = auth.currentUser?.uid;
      let unsubChats = null;
      if (currentUid) {
        unsubChats = listenToChatList(currentUid, (chats) => {
          const counts = {};
          chats.forEach(chat => {
            if (chat[`unreadCount_${currentUid}`]) {
              // Find the other participant's ID
              const otherId = chat.participants.find(p => p !== currentUid);
              if (otherId) {
                counts[otherId] = chat[`unreadCount_${currentUid}`];
              }
            }
          });
          setUnreadCounts(counts);
        });
      }

      return () => {
        mounted = false;
        if (unsubListener) unsubListener();
        if (unsubChats) unsubChats();
      };
    }, []),
  );

  // Apply search filter
  useEffect(() => {
    if (!searchQuery.trim()) {
      setFilteredFaculties(faculties);
      return;
    }

    const q = searchQuery.toLowerCase().trim();
    const filtered = faculties.filter((faculty) => {
      const name = (faculty.name || faculty.id || faculty.uid || "").toLowerCase();
      const dept = (faculty.departmentName || faculty.deptName || "").toLowerCase();
      const email = (faculty.email || "").toLowerCase();

      return name.includes(q) || dept.includes(q) || email.includes(q);
    });

    setFilteredFaculties(filtered);
  }, [searchQuery, faculties]);

  /**
   * Navigate to Chat
   */
  const handleFacultyPress = (faculty) => {
    router.push({
      pathname: "/cr-faculty-chat",
      params: {
        facultyId: faculty.uid || faculty.id,
        facultyName: faculty.name || "Faculty",
        repId: auth.currentUser?.uid,
      },
    });
  };

  /**
   * Render individual faculty card
   */
  const renderFacultyCard = ({ item: faculty }) => {
    const displayName = faculty.name || "Faculty Name";
    const subject = faculty.subjectName || "";
    const unreadCount = unreadCounts[faculty.uid || faculty.id] || 0;

    // Ensure we don't show UID in the department field
    let deptName = faculty.departmentName || faculty.deptName || "Faculty Member";
    if (/^[a-zA-Z0-9]{20,}$/.test(deptName)) {
      deptName = "Faculty Member";
    }

    return (
      <TouchableOpacity
        style={styles.facultyCard}
        onPress={() => handleFacultyPress(faculty)}
        activeOpacity={0.7}
      >
        <View style={styles.facultyCardHeader}>
          <View style={styles.avatarContainer}>
            <View style={styles.facultyAvatar}>
              <Text style={styles.facultyAvatarText}>
                {displayName.charAt(0).toUpperCase()}
              </Text>
            </View>
          </View>
          <View style={styles.facultyCardInfo}>
            <Text style={styles.facultyName} numberOfLines={1}>{displayName}</Text>
            <Text style={styles.facultyDept} numberOfLines={1}>{deptName}</Text>
          </View>
          <View style={styles.chatIconWrapper}>
            <View style={styles.chatBadge}>
              <Ionicons name="chatbubble-outline" size={22} color="#3b82f6" />
            </View>
            {unreadCount > 0 && (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadBadgeText}>
                  {unreadCount > 9 ? "10+" : unreadCount}
                </Text>
              </View>
            )}
          </View>
        </View>

        {subject ? (
          <View style={styles.subjectRow}>
            <Ionicons name="book-outline" size={14} color="#64748b" />
            <Text style={styles.subjectText}>{subject}</Text>
          </View>
        ) : null}

        <View style={styles.cardFooter}>
          <Text style={styles.footerText}>Tap to start communication</Text>
        </View>
      </TouchableOpacity>
    );
  };

  /**
   * Render states
   */
  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#1f2d3d" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Faculty Contacts</Text>
          <View style={{ width: 24 }} />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#3b82f6" />
          <Text style={styles.loadingText}>Loading assigned faculty...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (errorMsg) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#1f2d3d" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Faculty Contacts</Text>
          <View style={{ width: 24 }} />
        </View>
        <View style={styles.errorContainer}>
          <Ionicons name="alert-circle-outline" size={64} color="#ef4444" />
          <Text style={styles.errorText}>{errorMsg}</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => router.back()}
          >
            <Text style={styles.retryButtonText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#1f2d3d" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Faculty Contacts</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <Ionicons name="search" size={20} color="#94a3b8" style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search Faculty..."
          placeholderTextColor="#94a3b8"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery("")}>
            <Ionicons name="close-circle" size={18} color="#94a3b8" />
          </TouchableOpacity>
        )}
      </View>

      {/* Faculty List */}
      <FlatList
        data={filteredFaculties}
        renderItem={renderFacultyCard}
        keyExtractor={(item) => item.uid || item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons name="school-outline" size={64} color="#cbd5e1" />
            <Text style={styles.emptyText}>No assigned faculty found</Text>
            <Text style={styles.emptySubtext}>
              {searchQuery
                ? "Try searching for a different name."
                : "No faculty members are currently assigned to your class timetable."}
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight + 10 : 16,
    paddingBottom: 16,
    paddingHorizontal: 20,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#1f2d3d",
    textAlign: 'center',
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    marginHorizontal: 16,
    marginTop: 16,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    height: 44,
    fontSize: 15,
    color: "#1f2d3d",
  },
  listContent: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  facultyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#000",
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
  },
  facultyCardHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  facultyAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#3b82f6",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarContainer: {
    marginRight: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  facultyAvatarText: {
    fontSize: 20,
    fontWeight: "700",
    color: "#ffffff",
  },
  facultyCardInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  facultyName: {
    fontSize: 17,
    fontWeight: "700",
    color: "#1f2d3d",
    lineHeight: 22,
  },
  facultyDept: {
    fontSize: 13,
    color: "#64748b",
    marginTop: 2,
  },
  chatIconWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    height: 44,
  },
  chatBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  unreadBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#25d366', // WhatsApp Green
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#ffffff',
    paddingHorizontal: 4,
  },
  unreadBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },
  subjectRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  subjectText: {
    fontSize: 13,
    color: "#64748b",
    marginLeft: 6,
    fontWeight: "500",
  },
  cardFooter: {
    marginTop: 8,
  },
  footerText: {
    fontSize: 11,
    color: "#94a3b8",
    fontStyle: "italic",
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 16,
    fontSize: 15,
    color: "#64748b",
  },
  errorContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  errorText: {
    marginTop: 16,
    fontSize: 15,
    color: "#ef4444",
    textAlign: "center",
  },
  retryButton: {
    marginTop: 20,
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: "#3b82f6",
    borderRadius: 8,
  },
  retryButtonText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#ffffff",
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
  },
  emptyText: {
    marginTop: 16,
    fontSize: 16,
    fontWeight: "600",
    color: "#475569",
  },
  emptySubtext: {
    marginTop: 8,
    fontSize: 14,
    color: "#94a3b8",
    textAlign: "center",
    paddingHorizontal: 32,
  },
});

export default CRFacultyListScreen;
