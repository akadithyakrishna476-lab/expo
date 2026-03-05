
import {
    collection,
    doc,
    getDoc,
    getDocs,
    onSnapshot
} from "firebase/firestore";
import { db } from "../firebase/firebaseConfig";
import { resolveDeptCode } from "./facultyCRService";

/**
 * Fetch all unique faculty assigned to a specific class timetable
 */
export const fetchAssignedFaculty = async (departmentId, crYear) => {
    if (!departmentId || !crYear) return [];

    console.log(`🔍 [repFacultyService] Fetching faculty for: Dept=${departmentId}, Year=${crYear}`);

    // Resolve the display department (e.g., "IT") for the path
    const resolvedPathDept = resolveDeptCode(departmentId);
    if (!resolvedPathDept) {
        console.warn("⚠️ [repFacultyService] Could not resolve department code for:", departmentId);
        return [];
    }

    const facultyIds = new Set();
    // Ensure crYear is in "Year X" format
    let pathYear = crYear;
    if (!pathYear.startsWith("Year")) {
        const match = pathYear.match(/\d+/);
        pathYear = match ? `Year ${match[0]}` : pathYear;
    }

    const timetablePath = `timetable/${resolvedPathDept}/${pathYear}`;
    console.log(`📅 [repFacultyService] Accessing path: ${timetablePath}`);
    const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

    // 1. Iterate through all days in the timetable
    for (const day of days) {
        try {
            const slotsRef = collection(db, timetablePath, day, "slots");
            const slotsSnap = await getDocs(slotsRef);

            slotsSnap.forEach(slotDoc => {
                const slotData = slotDoc.data();
                if (slotData.facultyId) {
                    facultyIds.add(slotData.facultyId);
                }
            });
        } catch (e) {
            // console.log(`   No slots found for ${day}`);
        }
    }

    if (facultyIds.size === 0) return [];

    // 2. Fetch details for each faculty from users collection
    const facultyList = [];
    for (const fId of facultyIds) {
        try {
            const userRef = doc(db, "users", fId);
            const userSnap = await getDoc(userRef);
            if (userSnap.exists() && userSnap.data().role === "faculty") {
                const userData = userSnap.data();
                const deptCode = resolveDeptCode(userData.departmentId || userData.department || "", userData.departmentName || "");

                facultyList.push({
                    uid: fId,
                    id: fId,
                    ...userData,
                    deptName: userData.departmentName || deptCode,
                    departmentName: userData.departmentName || deptCode,
                });
            }
        } catch (e) { }
    }

    return facultyList;
};

/**
 * Real-time listener for assigned faculty
 */
export const listenToAssignedFaculty = (departmentId, crYear, onUpdate) => {
    if (!departmentId || !crYear) return () => { };

    const timetablePath = `timetable/${departmentId}/${crYear}`;
    const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

    const updateFaculty = async () => {
        const list = await fetchAssignedFaculty(departmentId, crYear);
        onUpdate(list);
    };

    const unsubscribers = [];
    for (const day of days) {
        const slotsRef = collection(db, timetablePath, day, "slots");
        const unsub = onSnapshot(slotsRef, () => {
            updateFaculty();
        });
        unsubscribers.push(unsub);
    }

    // Initial load
    updateFaculty();

    return () => unsubscribers.forEach(u => u());
};

export default {
    fetchAssignedFaculty,
    listenToAssignedFaculty
};
