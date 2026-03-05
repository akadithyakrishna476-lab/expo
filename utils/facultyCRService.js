/**
 * Faculty CR Service
 * Handles fetching active CRs for faculty members
 * Faculty can only see:
 * - Active CRs (isActive == true)
 * - From same department
 * - For selected year
 * - Only CR1 and CR2 (max 2 per year)
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot
} from "firebase/firestore";
import { db } from "../firebase/firebaseConfig";

// Map of standard department names/codes
const DEPT_MAP = {
  IT: "IT",
  "INFORMATION TECHNOLOGY": "IT",
  "INFORMATION TECH": "IT",
  CSE: "CSE",
  "COMPUTER SCIENCE": "CSE",
  "COMPUTER SCIENCE AND ENGINEERING": "CSE",
  CS: "CSE",
  ECE: "ECE",
  "ELECTRONICS AND COMMUNICATION": "ECE",
  "ELECTRONICS & COMMUNICATION": "ECE",
  EEE: "EEE",
  "ELECTRICAL AND ELECTRONICS": "EEE",
  "ELECTRICAL & ELECTRONICS": "EEE",
  MECH: "MECH",
  MECHANICAL: "MECH",
  "MECHANICAL ENGINEERING": "MECH",
  CIVIL: "CIVIL",
  "CIVIL ENGINEERING": "CIVIL",
  AIDS: "AIDS",
  "AI & DS": "AIDS",
  "ARTIFICIAL INTELLIGENCE": "AIDS",
  "AI/ML": "AI/ML",
  "AI & ML": "AI/ML",
};

/**
 * Resolve department code from various formats
 */
export const resolveDeptCode = (departmentId, departmentName = "") => {
  const safe = (val) => {
    if (val === undefined || val === null) return "";
    return String(val).trim().toUpperCase();
  };

  const normId = safe(departmentId);
  const normName = safe(departmentName);

  // 1. Try resolving from ID first
  if (DEPT_MAP[normId]) return DEPT_MAP[normId];

  // Check if ID contains standard code (e.g. "DEPARTMENT_IT")
  for (const code of Object.values(DEPT_MAP)) {
    if (normId === code || normId.includes(`_${code}`)) return code;
  }

  // 2. Try resolving from Name
  if (normName && DEPT_MAP[normName]) return DEPT_MAP[normName];

  // Fuzzy match name
  if (normName) {
    for (const [key, value] of Object.entries(DEPT_MAP)) {
      if (normName.includes(key)) return value;
    }
  }

  // 3. Fallback: Return ID if it exists and looks like a code (short), or UUID
  return departmentId || departmentName || "UNKNOWN";
};

/**
 * Normalize year to format like 'year_1', 'year_2', etc.
 */
const normalizeYearFormat = (year) => {
  if (!year) return "year_1";
  const s = String(year).trim().toLowerCase();

  // If already in format 'year_1'
  if (s.match(/^year_\d$/)) return s;

  // Extract number from various formats
  const match = s.match(/\d+/);
  if (match) {
    const num = parseInt(match[0], 10);
    if (num >= 1 && num <= 4) {
      return `year_${num}`;
    }
  }

  return "year_1";
};

/**
 * Fetch active CRs for a specific year and department
 * Returns only CRs where isActive == true
 * Maximum 2 CRs per year (CR1 and CR2)
 */
export const fetchActiveCRsForYear = async (
  facultyDepartment,
  selectedYear,
  facultyDeptName = ""
) => {
  if (!facultyDepartment) {
    console.warn("❌ Faculty department not provided");
    return [];
  }

  const deptCode = resolveDeptCode(facultyDepartment, facultyDeptName);
  const yearFormat = normalizeYearFormat(selectedYear || "year_1");

  // Also try the raw department ID if it's different from the resolved code
  const possibleDeptCodes = new Set([deptCode]);
  if (typeof facultyDepartment === 'string' && facultyDepartment.trim() && facultyDepartment !== deptCode) {
    possibleDeptCodes.add(facultyDepartment.trim());
  }

  console.log(`👥 Fetching active CRs for ${yearFormat}. Possible Depts: ${Array.from(possibleDeptCodes).join(', ')}`);

  const crMap = new Map();

  for (const code of possibleDeptCodes) {
    try {
      const crCollectionRef = collection(db, "classrepresentative", yearFormat, `department_${code}`);
      const crSnapshot = await getDocs(crCollectionRef);
      console.log(`   - Found ${crSnapshot.docs.length} total docs in classrepresentative/${yearFormat}/department_${code}`);

      for (const crDoc of crSnapshot.docs) {
        const crData = crDoc.data();

        // Detailed check for logging
        const isActive = crData.active === true || crData.activeRep === true || crData.isActive === true;
        if (!isActive) {
          console.log(`     ⚠️ CR ${crDoc.id} in ${yearFormat} is NOT active. Data:`, JSON.stringify(crData));
          continue;
        }

        const userId = crData.userId || crData.uid || crData.authUid;
        // CREATE UNIQUE KEY: combining year, dept, and doc/user ID to avoid collisions
        const uniqueKey = `${yearFormat}_${code}_${userId || crDoc.id}`;

        console.log(`     ✅ Adding CR: ${crData.name || crDoc.id} (${yearFormat})`);

        let userProfile = null;
        if (userId) {
          try {
            const userDocRef = doc(db, "users", userId);
            const userDoc = await getDoc(userDocRef);
            if (userDoc.exists()) {
              userProfile = { id: userDoc.id, ...userDoc.data() };
            }
          } catch (e) { /* ignore user fetch error */ }
        }

        const mergedCR = {
          crDocId: crDoc.id,
          name: crData.name || userProfile?.name || "CR",
          email: crData.email || userProfile?.email || "",
          year: yearFormat,
          crYear: crData.crYear || yearFormat.replace("year_", "Year "),
          departmentId: deptCode,
          section: crData.section || userProfile?.section || "",
          isActive: true,
          uid: userId, // Add this explicitly for chat connectivity
          userId: userId,
          ...userProfile,
          ...crData,
          id: uniqueKey, // Ensure uniqueKey overwrites any 'id' from crData
        };

        crMap.set(uniqueKey, mergedCR);
      }
    } catch (error) {
      console.warn(`⚠️ Could not fetch from ${yearFormat}/department_${code}:`, error.message);
    }
  }

  const finalCRList = Array.from(crMap.values());
  console.log(`   Found ${finalCRList.length} CRs across checked paths for ${yearFormat}`);
  return finalCRList;
};

/**
 * Real-time listener for active CRs for a specific year
 */
export const setupActiveCRsListener = (
  facultyDepartment,
  selectedYear,
  onUpdate,
  facultyDeptName = ""
) => {
  try {
    if (!facultyDepartment || !onUpdate) {
      console.warn("❌ Missing parameters for CRs listener");
      return () => { };
    }

    const deptCode = resolveDeptCode(facultyDepartment, facultyDeptName);
    const yearFormat = normalizeYearFormat(selectedYear || "year_1");

    // Support multiple paths for real-time updates too
    const possibleDeptCodes = new Set([deptCode]);
    if (typeof facultyDepartment === 'string' && facultyDepartment.trim() && facultyDepartment !== deptCode) {
      possibleDeptCodes.add(facultyDepartment.trim());
    }

    console.log(`🔔 Setting up real-time listener for ${yearFormat}. Monitoring depts: ${Array.from(possibleDeptCodes).join(', ')}`);

    const refreshData = async () => {
      const data = await fetchActiveCRsForYear(facultyDepartment, selectedYear, facultyDeptName);
      onUpdate(data);
    };

    const unsubscribers = [];

    // Listen to all possible department paths
    for (const code of possibleDeptCodes) {
      const q = collection(db, "classrepresentative", yearFormat, `department_${code}`);
      const unsub = onSnapshot(q, async () => {
        await refreshData();
      }, (err) => console.error(`Listener error for ${yearFormat}/department_${code}:`, err));
      unsubscribers.push(unsub);
    }

    // Initial fetch
    refreshData();

    return () => unsubscribers.forEach(unsub => unsub());
  } catch (error) {
    console.error("❌ Error setting up CRs listener:", error);
    return () => { };
  }
};

/**
 * Validate CR can be contacted by Faculty
 */
export const validateCRForFaculty = async (crId, facultyDepartment) => {
  try {
    if (!crId || !facultyDepartment) {
      console.warn("❌ Missing crId or department for validation");
      return false;
    }

    const deptCode = resolveDeptCode(facultyDepartment);

    let crExists = false;
    for (let year = 1; year <= 4; year++) {
      const yearCRs = await fetchActiveCRsForYear(facultyDepartment, String(year));
      if (yearCRs.some((rep) => rep.id === crId)) {
        crExists = true;
        break;
      }
    }

    return crExists;
  } catch (error) {
    console.error("❌ Error validating CR:", error);
    return false;
  }
};

/**
 * Real-time listener for ALL active CRs across all 4 years
 */
export const setupAllActiveCRsListener = (facultyDepartment, onUpdate, facultyDeptName = "") => {
  try {
    if (!facultyDepartment || !onUpdate) {
      console.warn("❌ Missing parameters for All CRs listener");
      return () => { };
    }

    const deptCode = resolveDeptCode(facultyDepartment, facultyDeptName);
    const possibleDeptCodes = new Set([deptCode]);
    if (typeof facultyDepartment === 'string' && facultyDepartment.trim() && facultyDepartment !== deptCode) {
      possibleDeptCodes.add(facultyDepartment.trim());
    }

    console.log(`🔔 Setting up aggregate real-time listener. Monitoring depts: ${Array.from(possibleDeptCodes).join(', ')}`);

    const fetchAllYears = async () => {
      const combined = [];
      for (let yearNum = 1; yearNum <= 4; yearNum++) {
        const yearCrs = await fetchActiveCRsForYear(facultyDepartment, String(yearNum), facultyDeptName);
        combined.push(...yearCrs);
      }
      // Sort by Year Ascending
      combined.sort((a, b) => {
        const yearA = parseInt(a.year.replace("year_", ""));
        const yearB = parseInt(b.year.replace("year_", ""));
        return yearA - yearB;
      });
      onUpdate(combined);
    };

    const unsubscribers = [];
    for (let yearNum = 1; yearNum <= 4; yearNum++) {
      const yearStr = `year_${yearNum}`;
      for (const code of possibleDeptCodes) {
        const q = collection(db, "classrepresentative", yearStr, `department_${code}`);
        const unsub = onSnapshot(q, async () => {
          await fetchAllYears();
        }, (err) => console.error(`Listener error for ${yearStr}/department_${code}:`, err));
        unsubscribers.push(unsub);
      }
    }

    // Initial fetch
    fetchAllYears().catch(err => console.error("Initial fetch failed:", err));

    return () => unsubscribers.forEach(unsub => unsub());
  } catch (error) {
    console.error("❌ Error setting up All CRs listener:", error);
    return () => { };
  }
};

/**
 * Get all years that have active CRs
 */
export const getYearsWithActiveCRs = async (facultyDepartment) => {
  try {
    if (!facultyDepartment) return [];

    const years = ["year_1", "year_2", "year_3", "year_4"];
    const results = [];

    for (const year of years) {
      const crs = await fetchActiveCRsForYear(facultyDepartment, year);
      if (crs.length > 0) {
        results.push({
          year,
          yearLabel: `Year ${year.replace("year_", "")}`,
          crCount: crs.length,
        });
      }
    }

    return results;
  } catch (error) {
    console.error("❌ Error getting years with CRs:", error);
    return [];
  }
};

export default {
  resolveDeptCode,
  normalizeYearFormat,
  fetchActiveCRsForYear,
  setupActiveCRsListener,
  setupAllActiveCRsListener,
  validateCRForFaculty,
  getYearsWithActiveCRs,
};
