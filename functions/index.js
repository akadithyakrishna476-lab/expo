const functions = require("firebase-functions");
const admin = require("firebase-admin");

admin.initializeApp();

const db = admin.firestore();

/**
 * Standardizes department codes (ported from frontend todoHelpers.js)
 */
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
};

const resolveDeptCode = (departmentId, departmentName = "") => {
  const normalize = (str) => (str || "").toString().toUpperCase().trim();
  const normId = normalize(departmentId);
  if (DEPT_MAP[normId]) return DEPT_MAP[normId];

  for (const code of Object.values(DEPT_MAP)) {
    if (normId === code || normId.includes(`_${code}`)) return code;
  }

  const normName = normalize(departmentName);
  if (DEPT_MAP[normName]) return DEPT_MAP[normName];

  for (const [key, value] of Object.entries(DEPT_MAP)) {
    if (normName.includes(key)) return value;
  }

  return departmentId || "UNKNOWN";
};

const normalizeYear = (value) =>
  (value || "")
    .toString()
    .replace(/[^0-9]/g, "")
    .trim();

const normalizeYearLevel = (value) => {
  const digits = normalizeYear(value);
  if (digits.length === 1) return digits;
  return "";
};

const isRepUser = (user = {}) => {
  const role = (user.role || user.role_level || "")
    .toString()
    .toLowerCase()
    .trim();
  return (
    user.activeRep === true &&
    (role === "cr" || role === "rep" || user.isCR || user.isRepresentative)
  );
};

const buildChatId = (facultyId, repId) => [facultyId, repId].sort().join("_");

/**
 * Triggered on any change to the classrepresentative collection.
 * Automatically syncs the staffAdvisors collection with active reps.
 */
exports.syncClassRepToAdvisors = functions
  .region("asia-south1")
  .firestore.document(
    "classrepresentative/{yearBucket}/{deptSubCollection}/{repId}",
  )
  .onWrite(async (change, context) => {
    const { yearBucket, deptSubCollection } = context.params;

    // Get data from the document (either before or after the change)
    const data = change.after.exists
      ? change.after.data()
      : change.before.data();

    if (!data) {
      console.log("No data found for document change");
      return null;
    }

    const departmentId = data.departmentId;
    const joiningYear = (data.joiningYear || "")
      .toString()
      .replace(/[^0-9]/g, "");

    if (!departmentId || !joiningYear) {
      console.warn(
        `[Sync] Missing essential data for sync. Dept: ${departmentId}, Year: ${joiningYear}`,
      );
      return null;
    }

    const targetYearNum = parseInt(joiningYear, 10);
    const targetDeptCode = resolveDeptCode(
      departmentId,
      data.departmentName || "",
    );
    const targetDeptSub = `department_${targetDeptCode}`;

    console.log(
      `[Sync] Triggered by ${context.params.repId}. Batch: ${joiningYear}, Dept: ${targetDeptCode}`,
    );

    // 1. Fetch all active CRs for this specific batch across all year buckets
    const yearBuckets = ["year_1", "year_2", "year_3", "year_4"];
    let activeRepsList = [];

    await Promise.all(
      yearBuckets.map(async (bucket) => {
        try {
          // We search in the standardized subcollection for this department
          const crRefs = db
            .collection("classrepresentative")
            .doc(bucket)
            .collection(targetDeptSub);
          const snapshot = await crRefs
            .where("active", "==", true)
            .where("joiningYear", "==", targetYearNum)
            .get();

          snapshot.forEach((doc) => {
            const d = doc.data();
            activeRepsList.push({
              repId: d.authUid || d.userId || d.uid || doc.id,
              repName: d.name || "Class Representative",
              departmentId: targetDeptCode,
              joiningYear: targetYearNum,
              crYear: d.crYear || bucket.replace("year_", "Year "),
            });
          });
        } catch (err) {
          console.warn(`[Sync] Error querying bucket ${bucket}:`, err.message);
        }
      }),
    );

    // Deduplicate by repId
    const uniqueRepsMap = new Map();
    activeRepsList.forEach((rep) => uniqueRepsMap.set(rep.repId, rep));
    const finalReps = Array.from(uniqueRepsMap.values());

    console.log(
      `[Sync] Found ${finalReps.length} verified active reps:`,
      finalReps.map((r) => r.repName).join(", "),
    );

    // 2. Update matching Staff Advisors
    const saSnap = await db.collection("staffAdvisors").get();
    const batch = db.batch();
    let updatedCount = 0;

    saSnap.forEach((saDoc) => {
      const saData = saDoc.data();
      const saYear = (saData.joiningYear || saData.advisorJoiningYear || "")
        .toString()
        .replace(/[^0-9]/g, "");
      const saDept = resolveDeptCode(
        saData.departmentId || saData.departmentCode || saData.department || "",
        saData.departmentName || "",
      );

      if (saYear === joiningYear && saDept === targetDeptCode) {
        batch.update(saDoc.ref, {
          advisedReps: finalReps,
          // Mandatory cleanup of ALL hardcoded/legacy fields
          assignedClassRepId: admin.firestore.FieldValue.delete(),
          assignedClassRepName: admin.firestore.FieldValue.delete(),
          repName: admin.firestore.FieldValue.delete(),
          repId: admin.firestore.FieldValue.delete(),
          advisedRepId: admin.firestore.FieldValue.delete(),
          advisedRepName: admin.firestore.FieldValue.delete(),

          lastSyncAt: admin.firestore.FieldValue.serverTimestamp(),
          syncStatus: "synced_with_cr_v2",
        });
        updatedCount++;
      }
    });

    if (updatedCount > 0) {
      await batch.commit();
      console.log(
        `[Sync] Successfully updated ${updatedCount} advisors. Array now synced with: ${finalReps.length} reps.`,
      );
    } else {
      console.log(
        `[Sync] No matching advisors found for ${joiningYear} ${targetDeptCode}`,
      );
    }

    return null;
  });

/**
 * Ensures each active rep has advisorId/advisorName set based on department + joiningYear.
 * Triggered whenever a classrepresentative document is created/updated.
 */
exports.linkRepToAdvisor = functions
  .region("asia-south1")
  .firestore.document(
    "classrepresentative/{yearBucket}/{deptSubCollection}/{repId}",
  )
  .onWrite(async (change, context) => {
    if (!change.after.exists) return null;

    const data = change.after.data() || {};

    // Only process active reps with activeRep=true
    if (data.active === false || data.activeRep !== true) return null;

    const joiningYear = normalizeYear(data.joiningYear);
    const departmentRaw =
      data.departmentId ||
      context.params.deptSubCollection?.replace("department_", "") ||
      "";
    const deptCode = resolveDeptCode(departmentRaw, data.departmentName || "");
    const facultyId = data.facultyId || null;

    if (!joiningYear || !deptCode || !facultyId) {
      console.log(
        "[LinkRepToAdvisor] Missing dept/year/faculty for rep:",
        context.params.repId,
      );
      return null;
    }

    const repRef = change.after.ref;
    const repUid = data.authUid || data.userId || data.uid || null;
    const updates = [];

    // Update classrepresentative doc with facultyId and activeRep flags
    if (data.activeRep !== true) {
      updates.push(
        repRef.set(
          {
            facultyId: facultyId,
            activeRep: true,
            linkedAt: admin.firestore.FieldValue.serverTimestamp(),
            linkSource: "cloud_rep_trigger",
          },
          { merge: true },
        ),
      );
    }

    // Update user doc with facultyId and activeRep flags
    if (repUid) {
      updates.push(
        db.collection("users").doc(repUid).set(
          {
            facultyId: facultyId,
            activeRep: true,
            departmentId: deptCode,
            joiningYear: joiningYear,
            isRepresentative: true,
            isCR: true,
            linkedAt: admin.firestore.FieldValue.serverTimestamp(),
            linkSource: "cloud_rep_trigger",
          },
          { merge: true },
        ),
      );
    }

    if (updates.length > 0) {
      await Promise.all(updates);
      console.log(
        `[LinkRepToAdvisor] Linked rep ${context.params.repId} to faculty ${facultyId}`,
      );
    }

    return null;
  });

/**
 * When a staff advisor is created/updated, backfills facultyId and activeRep on all matching active reps.
 */
exports.linkAdvisorToExistingReps = functions
  .region("asia-south1")
  .firestore.document("staffAdvisors/{advisorDocId}")
  .onWrite(async (change, context) => {
    if (!change.after.exists) return null;

    const advisorData = change.after.data() || {};
    const facultyId =
      advisorData.advisorId ||
      advisorData.facultyId ||
      context.params.advisorDocId;
    const advisorName =
      advisorData.advisorName || advisorData.name || "Staff Advisor";
    const joiningYear = normalizeYear(
      advisorData.joiningYear || advisorData.advisorJoiningYear,
    );
    const deptCode = resolveDeptCode(
      advisorData.departmentId ||
        advisorData.departmentCode ||
        advisorData.department ||
        "",
      advisorData.departmentName || "",
    );

    if (!facultyId || !joiningYear || !deptCode) {
      console.log("[LinkAdvisorToExistingReps] Missing advisor data", {
        facultyId,
        joiningYear,
        deptCode,
      });
      return null;
    }

    const yearBuckets = ["year_1", "year_2", "year_3", "year_4"];
    const updates = [];

    await Promise.all(
      yearBuckets.map(async (bucket) => {
        const crSnap = await db
          .collection("classrepresentative")
          .doc(bucket)
          .collection(`department_${deptCode}`)
          .where("active", "==", true)
          .get();

        crSnap.forEach((repDoc) => {
          const repData = repDoc.data() || {};
          const repYear = normalizeYear(repData.joiningYear);
          if (repYear !== joiningYear) return;

          // Update rep doc with facultyId and activeRep flags
          updates.push(
            repDoc.ref.set(
              {
                facultyId,
                activeRep: true,
                advisorName,
                linkedAt: admin.firestore.FieldValue.serverTimestamp(),
                linkSource: "cloud_advisor_trigger",
              },
              { merge: true },
            ),
          );

          // Update user doc with facultyId and activeRep flags
          const repUid =
            repData.authUid || repData.userId || repData.uid || null;
          if (repUid) {
            updates.push(
              db.collection("users").doc(repUid).set(
                {
                  facultyId,
                  activeRep: true,
                  advisorName,
                  departmentId: deptCode,
                  joiningYear,
                  isRepresentative: true,
                  isCR: true,
                  linkedAt: admin.firestore.FieldValue.serverTimestamp(),
                  linkSource: "cloud_advisor_trigger",
                },
                { merge: true },
              ),
            );
          }
        });
      }),
    );

    if (updates.length > 0) {
      await Promise.all(updates);
      console.log(
        `[LinkAdvisorToExistingReps] Linked ${updates.length} records for faculty ${facultyId}`,
      );
    } else {
      console.log(
        `[LinkAdvisorToExistingReps] No matching reps found for faculty ${facultyId}`,
      );
    }

    return null;
  });

/**
 * Auto-create/update faculty↔activeRep chats when timetable subject assignment is added/updated.
 * Path expected: timetable/{departmentId}/{yearKey}/{subjectCode}
 */
exports.createChatsOnTimetableAssignment = functions
  .region("asia-south1")
  .firestore.document("timetable/{departmentId}/{yearKey}/{subjectCode}")
  .onWrite(async (change, context) => {
    if (!change.after.exists) return null;

    const data = change.after.data() || {};
    const facultyId = data.facultyId || data.assignedFacultyId || null;
    const departmentId = resolveDeptCode(
      context.params.departmentId || data.departmentId || data.department || "",
      data.departmentName || "",
    );

    const yearKey = context.params.yearKey || data.year || "";
    const timetableJoiningYear = normalizeYear(
      data.joiningYear || data.batch || "",
    );
    const timetableYearLevel =
      normalizeYearLevel(yearKey) || normalizeYearLevel(data.year);
    const subjectCode = context.params.subjectCode || data.subjectCode || "";
    const subjectName = data.subjectName || data.subjectFullName || subjectCode;

    if (
      !facultyId ||
      !departmentId ||
      (!timetableJoiningYear && !timetableYearLevel)
    ) {
      console.log("[CreateChatsOnTimetable] Missing mandatory fields", {
        facultyId,
        departmentId,
        timetableJoiningYear,
        timetableYearLevel,
      });
      return null;
    }

    const repsSnap = await db
      .collection("users")
      .where("activeRep", "==", true)
      .get();

    const batch = db.batch();
    let updates = 0;

    repsSnap.forEach((repDoc) => {
      const rep = repDoc.data() || {};
      if (!isRepUser(rep)) return;

      const repDept = resolveDeptCode(
        rep.departmentId || rep.departmentCode || rep.department || "",
        rep.departmentName || "",
      );
      if (repDept !== departmentId) return;

      const repJoiningYear = normalizeYear(rep.joiningYear);
      const repYearLevel =
        normalizeYearLevel(rep.currentYear) ||
        normalizeYearLevel(rep.year) ||
        normalizeYearLevel(rep.crYear);

      const yearMatched =
        (timetableJoiningYear &&
          repJoiningYear &&
          timetableJoiningYear === repJoiningYear) ||
        (timetableYearLevel &&
          repYearLevel &&
          timetableYearLevel === repYearLevel);

      if (!yearMatched) return;

      const repId = repDoc.id;
      const chatId = buildChatId(facultyId, repId);
      const chatRef = db.collection("chats").doc(chatId);

      batch.set(
        chatRef,
        {
          chatId,
          facultyId,
          repId,
          participants: [facultyId, repId],
          department: departmentId,
          year: timetableJoiningYear || timetableYearLevel || "",
          repType:
            rep.repType ||
            (rep.crPosition === 1
              ? "CR1"
              : rep.crPosition === 2
                ? "CR2"
                : "CR"),
          facultyName: data.facultyName || "Faculty",
          repName: rep.name || "Representative",
          subjectCodes: admin.firestore.FieldValue.arrayUnion(subjectCode),
          subjectNames: admin.firestore.FieldValue.arrayUnion(subjectName),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true },
      );

      updates += 1;
    });

    if (updates > 0) {
      await batch.commit();
      console.log(
        `[CreateChatsOnTimetable] Upserted ${updates} chats for faculty ${facultyId} (${departmentId})`,
      );
    } else {
      console.log(
        `[CreateChatsOnTimetable] No active reps matched for faculty ${facultyId} (${departmentId})`,
      );
    }

    return null;
  });
