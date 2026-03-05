/**
 * Subject Mapping - Master list of subject codes to their full names
 * Used as fallback when subject names are not available in timetable data
 */

// Master subject mapping
const SUBJECT_NAME_MAPPING = {
  // HUT - Human Values and Ethics / Interdisciplinary courses
  HUT300: "Industrial Engineering & Facility Technology",
  HUT200: "Professional Ethics",
  HUT100: "Human Values & Ethics",

  // IT Department subjects
  ITT308: "Comprehensive Course Work",
  ITT332: "Soft Computing",
  ITT304: "Algorithm Analysis & Design",
  ITT334: "Mini Project",
  ITT302: "Data Science",
  ITT303: "Web Development",
  ITT305: "Mobile Application Development",
  ITT306: "Cloud Computing",
  ITT307: "Artificial Intelligence",
  ITT309: "Database Systems",
  ITT310: "Software Engineering",

  // CSE Department subjects (sample)
  CSE301: "Database Management Systems",
  CSE302: "Operating Systems",
  CSE303: "Computer Networks",
  CSE304: "Compiler Design",
  CSE305: "Distributed Systems",

  // ECE Department subjects (sample)
  ECE301: "Digital Signal Processing",
  ECE302: "Microcontrollers",
  ECE303: "Power Electronics",
  ECE304: "Control Systems",

  // MECH Department subjects (sample)
  MECH301: "Thermodynamics",
  MECH302: "Fluid Mechanics",
  MECH303: "Machine Design",
  MECH304: "Manufacturing Processes",

  // Add more subjects as needed above this line
};

/**
 * Get the full subject name from a subject code
 * @param {string} subjectCode - The subject code (e.g., "HUT300")
 * @returns {string|null} - The full subject name, or null if not found
 */
export const getSubjectNameFromCode = (subjectCode) => {
  if (!subjectCode) return null;
  return SUBJECT_NAME_MAPPING[subjectCode] || null;
};

/**
 * Check if a subject exists in the mapping
 * @param {string} subjectCode - The subject code
 * @returns {boolean}
 */
export const hasSubjectMapping = (subjectCode) => {
  return SUBJECT_NAME_MAPPING.hasOwnProperty(subjectCode);
};

/**
 * Enhanced subject name resolver - tries multiple sources
 * Ensures subject codes are mapped to full names with multiple fallback strategies
 * @param {string} subjectCode - The subject code (e.g., "ITT302")
 * @param {string} slotName - Name from the slot document (optional)
 * @returns {string} - The best available full subject name
 */
export const resolveSubjectName = (subjectCode, slotName) => {
  if (!subjectCode) return null;

  // 1. Check if slot name is provided and different from code
  if (
    slotName &&
    slotName.trim() &&
    slotName !== subjectCode &&
    slotName !== subjectCode.toUpperCase()
  ) {
    return slotName.trim();
  }

  // 2. Try to find the subject in the master mapping (Primary Source)
  const mappedName = getSubjectNameFromCode(subjectCode);
  if (mappedName) {
    return mappedName;
  }

  // 3. Fallback to code itself if mapping doesn't exist
  // This ensures we always return something instead of null
  return subjectCode || null;
};

export default SUBJECT_NAME_MAPPING;
