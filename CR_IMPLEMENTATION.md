# CR (Class Representative) Interface Implementation

## 🎯 Overview

This document describes the complete implementation of the CR (Class Representative) interface for ClassConnect, including faculty discovery, real-time 2-way chat, and automatic timetable synchronization.

## 📋 Features Implemented

### 1. **CR Validation on Login** ✅

- **Validation Criteria:**
  - `role == "class_representative"` or `role == "cr"`
  - `isActive == true`
  - `department` exists (not null/empty)
  - `year` exists (not null/empty)

- **Error Handling:**
  - Shows: "Access denied. You are not an active representative." if validation fails
  - Prevents login if CR is deactivated
  - Ensures department and year are properly assigned

**Location:** [screens/CRLoginScreen.js](screens/CRLoginScreen.js#L120-L150)

---

### 2. **Faculty Fetch Logic (Two Sources)** ✅

CR sees faculty from **two combined sources**:

#### Source 1: Department Faculty

```javascript
Query: users collection
where role == "faculty"
and departmentId == CR.department

Returns: All faculty in CR's department
```

#### Source 2: Timetable Faculty

```javascript
Query: timetable/{department}/{year}/{day}/slots
for each Monday-Friday:
  - Extract facultyId from each slot
  - Collect unique facultyIds
  - Include assigned days and subjects

Returns: All faculty assigned in timetable slots for CR's year
```

#### Combined List

- Merge both sources
- Remove duplicates
- Prioritize details from department faculty if available
- Mark source for each faculty (department | timetable | both)

**Location:** [utils/crFacultyService.js](utils/crFacultyService.js#L42-L180)

---

### 3. **Real-Time Timetable Listening** ✅

- **Listener Setup:**

  ```javascript
  setupTimetableListener(crDepartment, crYear, onUpdate);
  ```

  - Listens to: `timetable/{department}/{year}/*/slots`
  - Triggers on: New slots added, facultyId changes, subjects updated
  - Auto-refreshes CR chat list
  - No restart required

- **Where Used:**
  - CRFacultyListScreen displays real-time updates
  - Chat list auto-refreshes when faculty assigned/removed

**Location:** [utils/crFacultyService.js](utils/crFacultyService.js#L195-L247)

---

### 4. **Real-Time 2-Way Chat** ✅

#### Chat Creation Logic

```
When CR clicks a faculty:
1. Check if chat exists:
   - participants contains [crId, facultyId]
   - department matches
   - year matches

2. If exists → Open chat
3. If not → Create new chat
```

#### Data Structure

```
Collection: crChats
├── chatId (document)
│   ├── crId (string)
│   ├── facultyId (string)
│   ├── participants: [crId, facultyId]
│   ├── department (string)
│   ├── departmentName (string)
│   ├── year (string)
│   ├── crName (string)
│   ├── createdAt (timestamp)
│   ├── updatedAt (timestamp)
│   ├── lastMessage (string)
│   ├── messageCount (number)
│   └── isActive (boolean)
│
├── messages (subcollection)
│   └── messageId (document)
│       ├── senderId (string)
│       ├── senderType: "cr" | "faculty"
│       ├── senderName (string)
│       ├── text (string)
│       ├── timestamp (server timestamp)
│       ├── isRead (boolean)
│       └── readAt (timestamp)
```

#### Features

- **2-way messaging:** CR ↔ Faculty
- **Real-time updates:** Using onSnapshot listeners
- **Read receipts:** Messages marked as read when viewed
- **Unread count:** Track unread messages per chat
- **Department restricted:** Only same department allowed
- **Year restricted:** Only assigned year level allowed

**Location:** [utils/crChatService.js](utils/crChatService.js)

---

### 5. **Chat Validation** ✅

#### Pre-Chat Validation

Before opening chat, verify:

```
1. CR.isActive == true
   → "CR access denied: Not an active representative"

2. Faculty.role == "faculty"
   → "Access denied: Faculty role mismatch"

3. Faculty.isActive == true
   → "Faculty is not active"

4. Faculty.department == CR.department
   → "Access denied: Department mismatch"

5. FacultyId exists in:
   - Department faculty list OR
   - Timetable slots of CR.year
   → "Access denied for this chat"
```

**Location:** [utils/crChatService.js](utils/crChatService.js#L42-L105)

---

## 🏗️ Architecture

### File Structure

```
utils/
├── crFacultyService.js      # Faculty fetching + timetable listening
├── crChatService.js          # Chat creation + messaging + validation

screens/
├── CRLoginScreen.js          # Enhanced with validation
├── CRFacultyListScreen.js    # Faculty directory with real-time sync
├── CRChatScreen.js           # 2-way real-time chat interface
└── CRDashboard.js            # Updated with Faculty Directory quick access

app/
├── cr-faculty-directory.js   # Route handler
└── cr-chat.js                # Route handler
```

---

## 🔄 User Flow

### 1. CR Login

```
CR enters email/password
         ↓
Firebase Authentication
         ↓
validateCRAccess() checks:
├─ role == "cr" ✓
├─ isActive == true ✓
├─ department exists ✓
└─ year exists ✓
         ↓
Login success → Store crData in AsyncStorage
```

### 2. Access Faculty Directory

```
CR taps "Faculty Directory" from dashboard
         ↓
CRFacultyListScreen loads:
├─ Department Faculty List (Source 1)
└─ Timetable Faculty List (Source 2)
         ↓
setupTimetableListener() monitors for changes
         ↓
Real-time updates when timetable changes
```

### 3. Start Chat with Faculty

```
CR selects faculty from list
         ↓
validateChatAccess() verifies:
├─ CR is active
├─ Faculty is active & valid role
├─ Department matches
└─ Faculty in accessible list
         ↓
getOrCreateChat() gets/creates chat
         ↓
subscribeToMessages() streams messages
         ↓
Chat opens with message history
```

### 4. Send/Receive Messages

```
CR types message
         ↓
sendMessage() validates & stores
         ↓
Message appears for both CR & Faculty in real-time
         ↓
markMessagesAsRead() updates read status
```

---

## 📊 Data Relationships

```
users (CR)
├── uid
├── email
├── role: "class_representative"
├── isActive: true
├── departmentId: "CSE"
├── departmentName: "Computer Science"
└── year: "year_2"

users (Faculty)
├── uid
├── email
├── role: "faculty"
├── isActive: true
├── departmentId: "CSE"
└── departmentName: "Computer Science"

timetable/{CSE}/{year_2}/Monday/slots
├── slot1
│   ├── facultyId: "fac_001@email.com"
│   ├── subject: "DSA"
│   └── ...
└── slot2
    ├── facultyId: "fac_002@email.com"
    └── ...

crChats/{chatId}
├── crId: "cr_uid"
├── facultyId: "fac_001@email.com"
├── department: "CSE"
├── year: "year_2"
└── messages (subcollection)
    └── message docs with senderId, text, timestamp, etc.
```

---

## 🔐 Security & Validation

### Database Permissions (Firestore Rules)

```javascript
// CR access control
match /crChats/{chatId} {
  allow read: if request.auth != null &&
             (request.auth.uid == resource.data.crId ||
              request.auth.uid == resource.data.facultyId);

  allow create: if isActiveCR() && isFacultyValid();
  allow update: if isParticipant();
}

match /crChats/{chatId}/messages/{messageId} {
  allow read, write: if isParticipant();
}
```

### App-Level Checks

1. **CR Validation** before every action
2. **Faculty Validation** before opening chat
3. **Department Matching** enforced
4. **Year Matching** enforced
5. **Active Status** verified

---

## 🚀 Features Demo

### Faculty Directory Screen

```
┌─────────────────────────────────────┐
│ Faculty Directory                   │ X
│ CSE • Year 2                        │
├─────────────────────────────────────┤
│ [  Search faculty...            ] X │
│                                     │
│ Sort by: [Name] [Source]           │
├─────────────────────────────────────┤
│ ┌──────────────────────────────────┐│
││ Dr. Ravi Kumar                     ││
││ ravi.kumar@email.com              ││
││ Computer Science                  ││
││ Teaches: Monday, Wednesday        ││
││ Subjects: DSA, Algorithms         ││
││ [Department] [Timetable]    ➜     ││
│└──────────────────────────────────┘│
│                                     │
│ 12 faculty accessible              │
│ Real-time updates enabled          │
└─────────────────────────────────────┘
```

### Chat Screen

```
┌─────────────────────────────────────┐
│ ◄ Dr. Ravi Kumar                  ⓘ│
│   CSE • Year 2                      │
├─────────────────────────────────────┤
│                                     │
│              Dr. Kumar              │
│            10:30 AM                 │
│  Hi, when can you review my code?  │
│                                     │
│                          You        │
│                      12:45 PM       │
│    Sure! Send it over tomorrow ✓   │
│                                     │
├─────────────────────────────────────┤
│ [__________ Type message... ] [↗]  │
└─────────────────────────────────────┘
```

---

## 🔧 Usage Examples

### Load Faculty List

```javascript
import {
  getCombinedFacultyList,
  setupTimetableListener,
} from "../utils/crFacultyService";

// Get faculty list
const faculties = await getCombinedFacultyList("CSE", "year_2");

// Setup real-time listener
const unsubscribe = setupTimetableListener("CSE", "year_2", () => {
  console.log("Timetable updated!");
  loadFacultyList(); // Refresh
});

// Cleanup
unsubscribe();
```

### Start Chat

```javascript
import {
  getOrCreateChat,
  validateChatAccess,
  sendMessage,
  subscribeToMessages,
} from "../utils/crChatService";

// Validate access
const validation = await validateChatAccess(crId, facultyId, crData);

// Create/get chat
const chat = await getOrCreateChat(crId, facultyId, crData);

// Listen to messages
const unsubscribe = subscribeToMessages(
  chat.chatId,
  (messages) => setMessages(messages),
  (error) => console.error(error),
);

// Send message
await sendMessage(chat.chatId, crId, "cr", "Hello!", crData.name);
```

---

## ✨ Key Features

| Feature                         | Status      | Details                                      |
| ------------------------------- | ----------- | -------------------------------------------- |
| CR Validation                   | ✅ Complete | login with isActive, department, year checks |
| Department Faculty Fetch        | ✅ Complete | From users collection with role filter       |
| Timetable Faculty Fetch         | ✅ Complete | From timetable slots, extracts facultyIds    |
| Combined Faculty List           | ✅ Complete | Merged with deduplication                    |
| Real-Time Listening             | ✅ Complete | Timetable changes trigger auto-refresh       |
| 2-Way Chat                      | ✅ Complete | CR ↔ Faculty messaging                       |
| Chat Validation                 | ✅ Complete | Pre-chat verification                        |
| Read Receipts                   | ✅ Complete | Message read status                          |
| Department Restriction          | ✅ Complete | Same dept only                               |
| Year Restriction                | ✅ Complete | Same year only                               |
| Auto-Update on Timetable Change | ✅ Complete | Real-time sync                               |

---

## 📱 Screens Created/Modified

1. **CRLoginScreen.js** - Enhanced validation
2. **CRDashboard.js** - Added Faculty Directory menu item
3. **CRFacultyListScreen.js** - NEW - Faculty directory with real-time sync
4. **CRChatScreen.js** - NEW - 2-way chat interface
5. **crFacultyService.js** - NEW - Faculty fetching utilities
6. **crChatService.js** - NEW - Chat management utilities

---

## 🔗 Route Mappings

| Route                   | Screen              | Location                    |
| ----------------------- | ------------------- | --------------------------- |
| `/cr-faculty-directory` | CRFacultyListScreen | app/cr-faculty-directory.js |
| `/cr-chat`              | CRChatScreen        | app/cr-chat.js              |

---

## 💡 Important Notes

1. **Faculty IDs:** Uses email as unique identifier (facultyId = faculty email)
2. **Department Code:** Resolved from department name (CSE, IT, ECE, etc.)
3. **Year Format:** Stored as `year_1`, `year_2`, `year_3`, `year_4`
4. **Timestamps:** Uses Firebase serverTimestamp() for consistency
5. **Real-Time Sync:** All listeners auto-cleanup on screen unmount
6. **Error Handling:** Comprehensive logging for debugging

---

## 🧪 Testing Checklist

- [ ] CR can login only if isActive=true
- [ ] CR sees department faculty in directory
- [ ] CR sees timetable-assigned faculty in directory
- [ ] Faculty list updates in real-time when timetable changes
- [ ] CR can open chat with any accessible faculty
- [ ] Chat shows message history
- [ ] CR can send messages
- [ ] Faculty receives messages in real-time
- [ ] Messages marked as read
- [ ] Cannot chat if CR deactivated
- [ ] Cannot chat if faculty from different department
- [ ] Cannot chat if faculty not in accessible list

---

## 📚 Reference

- Firestore Structure: `crChats/{chatId}/messages`
- Services: `crFacultyService.js`, `crChatService.js`
- Screens: `CRFacultyListScreen.js`, `CRChatScreen.js`
- Validation: Enhanced in `CRLoginScreen.js`
