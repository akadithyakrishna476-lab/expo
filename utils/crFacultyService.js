/**
 * CR Faculty Service
 * Handles faculty fetching from two sources:
 * 1. Department faculty list
 * 2. Timetable faculty assignments
 * Includes real-time listening for timetable changes
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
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
const resolveDeptCode = (departmentId, departmentName = "") => {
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

  // 3. Fallback: Return ID if it exists, or GEN
  return departmentId || departmentName || "GEN";
};

/**
 * Normalize year to format like 'year_1', 'year_2', etc.
 */
const normalizeYearFormat = (year) => {
  if (!year) return "Year 1";
  const s = String(year).trim().toLowerCase();

  // If already in format 'Year 1'
  if (s.match(/^year \d$/i)) {
    const num = s.match(/\d/)[0];
    return `Year ${num}`;
  }

  // Extract number from various formats (e.g., "year_1", "1", "First Year")
  const match = s.match(/\d+/);
  if (match) {
    const num = parseInt(match[0], 10);
    if (num >= 1 && num <= 4) {
      return `Year ${num}`;
    }
  }

  return "Year 1";
};

/**
 * Fetch all faculty from CR's department
 * Source 1: Users collection with role='faculty' and matching department
 */
export const fetchDepartmentFaculty = async (crDepartment, crDepartmentName = "") => {
  try {
    if (!crDepartment && !crDepartmentName) {
      console.warn("❌ CR Department not provided for faculty fetch");
      return [];
    }

    const deptCode = resolveDeptCode(crDepartment, crDepartmentName);
    console.log(`📚 Fetching department faculty for dept: ${deptCode}`);

    const usersRef = collection(db, "users");
    const q = query(
      usersRef,
      where("role", "==", "faculty"),
      where("departmentId", "==", deptCode),
    );

    const querySnapshot = await getDocs(q);
    const facultyList = querySnapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
      source: "department",
    }));

    console.log(
      `✅ Found ${facultyList.length} faculty in department ${deptCode}`,
    );
    return facultyList;
  } catch (error) {
    console.error("❌ Error fetching department faculty:", error);
    return [];
  }
};

/**
 * Fetch all faculty assigned in timetable for CR's year
 * Source 2: `timetable/{department}/{year}/{day}/slots` collection
 * Extract unique facultyIds from slot documents
 */
export const fetchTimetableFaculty = async (crDepartment, crYear, crDepartmentName = "") => {
  try {
    if ((!crDepartment && !crDepartmentName) || !crYear) {
      console.warn(
        "❌ CR Department or Year not provided for timetable faculty fetch",
      );
      return [];
    }

    const deptCode = resolveDeptCode(crDepartment, crDepartmentName);
    const yearFormat = normalizeYearFormat(crYear);

    console.log(`🗓️ Fetching timetable faculty for ${deptCode}/${yearFormat}`);

    const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
    const facultyIds = new Set();
    const facultyWorkload = {}; // Map to store subject/time info per faculty

    // Iterate through all days to fetch slots
    for (const day of days) {
      const slotsPath = `timetable/${deptCode}/${yearFormat}/${day}/slots`;
      const slotsRef = collection(db, slotsPath);
      const querySnapshot = await getDocs(slotsRef);

      querySnapshot.docs.forEach((slotDoc) => {
        const slotData = slotDoc.data();
        if (slotData.facultyId) {
          facultyIds.add(slotData.facultyId);
          if (!facultyWorkload[slotData.facultyId]) {
            facultyWorkload[slotData.facultyId] = {
              subjects: new Set(),
              schedule: [],
            };
          }
          if (slotData.subjectName || slotData.subject) {
            facultyWorkload[slotData.facultyId].subjects.add(slotData.subjectName || slotData.subject);
          }
          facultyWorkload[slotData.facultyId].schedule.push(`${day} ${slotData.time || ""}`);
        }
      });
    }

    console.log(`✅ Found ${facultyIds.size} unique faculty IDs in timetable`);

    // Fetch full faculty details from users collection
    const timetableFaculty = [];
    for (const facultyId of facultyIds) {
      try {
        const facultyDocSnap = await getDoc(doc(db, "users", facultyId));
        if (facultyDocSnap.exists()) {
          const facultyInfo = facultyDocSnap.data();
          // Requirement: role == "faculty"
          if (facultyInfo.role === "faculty") {
            timetableFaculty.push({
              id: facultyDocSnap.id,
              ...facultyInfo,
              subjectName: Array.from(facultyWorkload[facultyId].subjects).join(", "),
              schedule: facultyWorkload[facultyId].schedule,
            });
          }
        }
      } catch (err) {
        console.warn(`⚠️ Error fetching details for faculty ${facultyId}:`, err);
      }
    }

    return timetableFaculty;
  } catch (error) {
    console.error("❌ Error fetching timetable faculty:", error);
    return [];
  }
};

/**
 * Combine faculty from both sources (Department + Timetable)
 * Remove duplicates, prioritize details from department faculty if available
 */
export const getCombinedFacultyList = async (crDepartment, crYear) => {
  try {
    const [deptFaculty, timetableFaculty] = await Promise.all([
      fetchDepartmentFaculty(crDepartment),
      fetchTimetableFaculty(crDepartment, crYear),
    ]);

    // Create a map for quick lookup
    const facultyMap = new Map();

    // Add all department faculty (has more details)
    deptFaculty.forEach((faculty) => {
      facultyMap.set(faculty.id, {
        ...faculty,
        sources: ["department"],
      });
    });

    // Add timetable faculty, merging if already exists
    timetableFaculty.forEach((faculty) => {
      if (facultyMap.has(faculty.id)) {
        const existing = facultyMap.get(faculty.id);
        existing.sources.push("timetable");
        existing.assignedDays = faculty.assignedDays;
        existing.subjects = faculty.subjects;
      } else {
        facultyMap.set(faculty.id, {
          ...faculty,
          sources: ["timetable"],
        });
      }
    });

    const combinedList = Array.from(facultyMap.values());
    console.log(`🎯 Total combined faculty list: ${combinedList.length}`);

    return combinedList;
  } catch (error) {
    console.error("❌ Error getting combined faculty list:", error);
    return [];
  }
};

/**
 * Real-time listener for timetable changes
 * Refreshes faculty list when slots are added/modified
 */
export const setupTimetableListener = (
  crDepartment,
  crYear,
  onUpdate,
  crDepartmentName = "",
) => {
  try {
    if ((!crDepartment && !crDepartmentName) || !crYear || !onUpdate) {
      console.warn("❌ Missing parameters for timetable listener");
      return () => { };
    }

    const deptCode = resolveDeptCode(crDepartment, crDepartmentName);
    const yearFormat = normalizeYearFormat(crYear);

    console.log(
      `🔔 Setting up real-time listener for timetable: ${deptCode}/${yearFormat}`,
    );

    const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
    const unsubscribers = [];

    days.forEach((day) => {
      const slotsPath = `timetable/${deptCode}/${yearFormat}/${day}/slots`;
      const unsub = onSnapshot(collection(db, slotsPath), () => {
        onUpdate();
      }, (err) => console.error(`Timetable listener error for ${day}:`, err));
      unsubscribers.push(unsub);
    });

    // Return cleanup function
    return () => {
      console.log("🧹 Cleaning up timetable listeners");
      unsubscribers.forEach((unsub) => unsub());
    };
  } catch (error) {
    console.error("❌ Error setting up timetable listener:", error);
    return () => { };
  }
};

/**
 * Validate faculty can be contacted by CR
 * Check if faculty is in either department or timetable list
 */
export const validateFacultyForCR = async (facultyId, crDepartment, crYear) => {
  try {
    if (!facultyId || !crDepartment) {
      console.warn("❌ Missing facultyId or department for validation");
      return false;
    }

    // Fetch faculty data
    const facultyList = await getCombinedFacultyList(crDepartment, crYear);
    const facultyExists = facultyList.some((f) => f.id === facultyId);

    if (!facultyExists) {
      console.warn(`❌ Faculty ${facultyId} not found in combined list`);
      return false;
    }

    // Verify faculty details from users collection
    const usersRef = collection(db, "users");
    const q = query(usersRef, where("email", "==", facultyId));
    const querySnapshot = await getDocs(q);

    if (querySnapshot.empty) {
      console.warn(`❌ Faculty ${facultyId} not found in users collection`);
      return false;
    }

    const facultyData = querySnapshot.docs[0].data();

    // Check if faculty is active and has correct role
    if (facultyData.role !== "faculty" || !facultyData.isActive) {
      console.warn(
        `❌ Faculty ${facultyId} is not active or not a faculty member`,
      );
      return false;
    }

    console.log(`✅ Faculty ${facultyId} validated successfully`);
    return true;
  } catch (error) {
    console.error("❌ Error validating faculty:", error);
    return false;
  }
};

export default {
  resolveDeptCode,
  normalizeYearFormat,
  fetchDepartmentFaculty,
  fetchTimetableFaculty,
  getCombinedFacultyList,
  setupTimetableListener,
  validateFacultyForCR,
};
