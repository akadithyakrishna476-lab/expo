import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { doc, getDoc } from "firebase/firestore";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import {
  resolveDeptCode,
  setupAllActiveCRsListener
} from "../utils/facultyCRService";
import { listenToChatList } from "../utils/facultyRepChatService";
/**
 * FacultyCRListScreen
 *
 * Shows all active CRs (CR1 & CR2) for the years within the faculty's department.
 * Faculty can:
 * - View list of active CRs by year
 * - Search CRs by name
 * - Select year filter
 * - Tap a CR card to open chat
 *
 * Data source: Fetched using facultyCRService from:
 * - users collection (role === 'cr', isActive === true, departmentId matches faculty)
 * - classrepresentative collection (for CR1/CR2 designation and year validation)
 *
 * Real-time: Uses onSnapshot listener to auto-update when CR status changes
 */
export default function FacultyCRListScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [facultyData, setFacultyData] = useState(null);
  const [crList, setCRList] = useState([]); // Array of CR objects
  const [filteredCRs, setFilteredCRs] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedYear, setSelectedYear] = useState("All");
  const [errorMsg, setErrorMsg] = useState("");
  const [unreadCounts, setUnreadCounts] = useState({});

  // Available year options (1-4 + "All")
  const yearOptions = ["All", "1", "2", "3", "4"];

  /**
   * Initialize faculty data and load CRs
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

          const facultyProfileRef = doc(db, "faculty", currentUser.uid);
          const facultyProfileSnap = await getDoc(facultyProfileRef);

          let faculty = null;
          if (facultyProfileSnap.exists()) {
            faculty = { uid: currentUser.uid, ...facultyProfileSnap.data() };
          } else {
            const userDocRef = doc(db, "users", currentUser.uid);
            const userDocSnap = await getDoc(userDocRef);
            if (userDocSnap.exists()) {
              faculty = { uid: currentUser.uid, ...userDocSnap.data() };
            }
          }

          if (!faculty) {
            setErrorMsg("Faculty profile not found.");
            setLoading(false);
            return;
          }

          // Resolve department code from available fields
          const rawDeptId = faculty.department || faculty.departmentCode || faculty.deptId || "";
          const rawDeptName = faculty.departmentName || faculty.deptName || faculty.department || "";
          const resolvedDeptId = resolveDeptCode(rawDeptId, rawDeptName);

          if (!resolvedDeptId || resolvedDeptId === "GEN" || resolvedDeptId === "UNKNOWN") {
            setErrorMsg("Faculty department not recognized.");
            setLoading(false);
            return;
          }

          setFacultyData({ ...faculty, departmentId: resolvedDeptId });

          console.log(`[FacultyCRListScreen] v2.2 Activated for Dept: ${resolvedDeptId} (Raw: ${rawDeptId})`);

          // Setup real-time listener for ALL CRs across years 1-4
          // Pass the RAW department ID (could be UUID) to support dual-path fetching
          unsubListener = setupAllActiveCRsListener(
            rawDeptId || resolvedDeptId,
            (updatedCRs) => {
              if (mounted) {
                // Inclusive filter: if the service returned it and any active flag is set
                const activeReps = updatedCRs.filter(cr =>
                  cr.active === true || cr.activeRep === true || cr.isActive === true
                );
                setCRList(activeReps);
                setLoading(false);
              }
            },
            rawDeptName
          );
        } catch (error) {
          console.error("Error initializing Faculty CR List:", error);
          if (mounted) {
            setErrorMsg("Failed to load CR list.");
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

  /**
   * Filter CR list
   */
  useEffect(() => {
    let results = [...crList];

    if (selectedYear !== "All") {
      const yearFormat = `year_${selectedYear}`;
      results = results.filter((cr) => cr.year === yearFormat);
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      results = results.filter((cr) =>
        (cr.name || "").toLowerCase().includes(query) ||
        (cr.email || "").toLowerCase().includes(query)
      );
    }

    setFilteredCRs(results);
  }, [crList, selectedYear, searchQuery]);

  /**
   * Navigate to CR chat screen
   */
  const handleCRPress = (cr) => {
    if (!facultyData) {
      Alert.alert("Error", "Faculty session not found.");
      return;
    }

    router.push({
      pathname: "/faculty-cr-chat",
      params: {
        crId: cr.uid || cr.id, // Use actual UID for chat connectivity
        facultyId: facultyData.uid,
        crName: cr.name || "CR",
        crYear: cr.year || "",
        crType: cr.crType || "",
      },
    });
  };

  /**
   * Render individual CR card
   */
  const renderCRCard = ({ item: cr }) => {
    const displayName = cr.name || "CR Name";
    const yearNum = cr.year ? cr.year.replace("year_", "") : "";
    const displayYear = yearNum ? `Year ${yearNum}` : "Year Unknown";
    const displayType = cr.crType || "CR";
    const email = cr.email || "";
    const unreadCount = unreadCounts[cr.uid || cr.userId] || 0;

    return (
      <TouchableOpacity
        style={styles.crCard}
        onPress={() => handleCRPress(cr)}
        activeOpacity={0.7}
      >
        <View style={styles.crCardHeader}>
          <View style={styles.avatarContainer}>
            <View style={styles.crAvatar}>
              <Text style={styles.crAvatarText}>
                {displayName.charAt(0).toUpperCase()}
              </Text>
            </View>
          </View>
          <View style={styles.crCardInfo}>
            <Text style={styles.crName} numberOfLines={1}>{displayName}</Text>
            <View style={styles.yearRow}>
              <Text style={styles.crYear}>{displayYear}</Text>
              <View style={styles.crBadgeMini}>
                <Text style={styles.crBadgeMiniText}>{displayType}</Text>
              </View>
            </View>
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

        {email ? (
          <Text style={styles.crEmail} numberOfLines={1}>
            {email}
          </Text>
        ) : null}

        <View style={styles.crCardFooter}>
          <Text style={styles.chatLabel}>Tap to start communication</Text>
        </View>
      </TouchableOpacity>
    );
  };

  /**
   * Render loading state
   */
  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#1f2d3d" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Class Representatives</Text>
          <View style={{ width: 24 }} />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#3b82f6" />
          <Text style={styles.loadingText}>Loading CRs...</Text>
        </View>
      </SafeAreaView>
    );
  }

  /**
   * Render error state
   */
  if (errorMsg) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#1f2d3d" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Class Representatives</Text>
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
        <Text style={styles.headerTitle}>Class Representatives</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <Ionicons
          name="search"
          size={20}
          color="#94a3b8"
          style={styles.searchIcon}
        />
        <TextInput
          style={styles.searchInput}
          placeholder="Search CR by name..."
          placeholderTextColor="#94a3b8"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery("")}>
            <Ionicons name="close-circle" size={20} color="#94a3b8" />
          </TouchableOpacity>
        )}
      </View>

      {/* Year Filter */}
      <View style={styles.filterRow}>
        <Text style={styles.filterLabel}>Year:</Text>
        {yearOptions.map((year) => (
          <TouchableOpacity
            key={year}
            style={[
              styles.filterChip,
              selectedYear === year && styles.filterChipActive,
            ]}
            onPress={() => setSelectedYear(year)}
          >
            <Text
              style={[
                styles.filterChipText,
                selectedYear === year && styles.filterChipTextActive,
              ]}
            >
              {year}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* CR List */}
      <FlatList
        data={filteredCRs}
        renderItem={renderCRCard}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons name="people-outline" size={64} color="#cbd5e1" />
            <Text style={styles.emptyText}>No active CRs found</Text>
            <Text style={styles.emptySubtext}>
              {selectedYear !== "All"
                ? `No active Class Representatives found in Year ${selectedYear}`
                : "No active Class Representatives found in your department"}
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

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
    marginBottom: 12,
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
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  filterLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#475569",
    marginRight: 12,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginRight: 8,
  },
  filterChipActive: {
    backgroundColor: "#3b82f6",
    borderColor: "#3b82f6",
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#64748b",
  },
  filterChipTextActive: {
    color: "#ffffff",
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  crCard: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#000",
    shadowOpacity: 0.03,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  crCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  crAvatar: {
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
  crAvatarText: {
    fontSize: 20,
    fontWeight: "700",
    color: "#ffffff",
  },
  crCardInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  crName: {
    fontSize: 17,
    fontWeight: "700",
    color: "#1f2d3d",
    lineHeight: 22,
  },
  yearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  crYear: {
    fontSize: 13,
    color: "#64748b",
  },
  crBadgeMini: {
    marginLeft: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#dbeafe",
  },
  crBadgeMiniText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#3b82f6",
    textTransform: "uppercase",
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
  crEmail: {
    fontSize: 13,
    color: "#64748b",
    marginBottom: 8,
  },
  crCardFooter: {
    marginTop: 8,
  },
  chatLabel: {
    fontSize: 12,
    color: "#94a3b8",
    fontStyle: 'italic',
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
  },
});
