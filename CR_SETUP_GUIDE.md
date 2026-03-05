# CR Implementation - Setup & Integration Guide

## 📦 Files Created

### New Utilities

1. **[utils/crFacultyService.js](utils/crFacultyService.js)**
   - Faculty fetching from department
   - Faculty fetching from timetable
   - Combined list generation
   - Real-time timetable listening
   - Faculty validation

2. **[utils/crChatService.js](utils/crChatService.js)**
   - Chat creation logic
   - Chat access validation
   - Message sending/receiving
   - Real-time message listening
   - Read receipt management
   - Unread count tracking

### New Screens

1. **[screens/CRFacultyListScreen.js](screens/CRFacultyListScreen.js)**
   - Faculty directory display
   - Real-time faculty list
   - Search & filtering
   - Sort options (by name/source)
   - Opens chat when faculty selected

2. **[screens/CRChatScreen.js](screens/CRChatScreen.js)**
   - 2-way real-time messaging
   - Message history display
   - Read receipts
   - Pre-chat validation
   - Access denial handling

### Route Handlers

1. **[app/cr-faculty-directory.js](app/cr-faculty-directory.js)**
   - Routes to CRFacultyListScreen

2. **[app/cr-chat.js](app/cr-chat.js)**
   - Routes to CRChatScreen

### Documentation

1. **[CR_IMPLEMENTATION.md](CR_IMPLEMENTATION.md)** - Complete feature documentation

---

## 🔧 Modified Files

### [screens/CRLoginScreen.js](screens/CRLoginScreen.js)

**Changes:** Enhanced CR validation with 3 new checks

- Lines ~120-150: Added isActive check
- Lines ~121-126: Added department existence check
- Lines ~127-132: Added year existence check
- Error message: "Access denied. You are not an active representative."

### [screens/CRDashboard.js](screens/CRDashboard.js)

**Changes:** Added Faculty Directory menu item

- Moved "Faculty Chat" item to position 0 as "Faculty Directory"
- Color: #e74c3c (red)
- Icon: people
- Route: /cr-faculty-directory
- This appears first in the menu for quick access

---

## 🗄️ Firestore Collections Required

### 1. **crChats** Collection

```javascript
crChats/{chatId}
├── crId: string
├── facultyId: string
├── participants: array [crId, facultyId]
├── department: string
├── departmentName: string
├── year: string
├── crName: string
├── createdAt: timestamp
├── updatedAt: timestamp
├── lastMessage: string
├── messageCount: number
├── isActive: boolean

  // Subcollection
  └── messages/{messageId}
      ├── senderId: string
      ├── senderType: string ("cr" | "faculty")
      ├── senderName: string
      ├── text: string
      ├── timestamp: timestamp
      ├── isRead: boolean
      └── readAt: timestamp
```

### 2. **timetable** Collection (Already Exists)

Structure used:

```
timetable/{department}/{year}/{day}/slots/{slotId}
├── facultyId: string
├── subject: string
└── ... other slot data
```

### 3. **users** Collection (Already Exists)

Must include for CR:

```
users/{uid}
├── role: "class_representative" | "cr"
├── isActive: boolean (NEW REQUIREMENT)
├── departmentId: string
├── departmentName: string
├── year: string (or found from classrepresentative
└── ...
```

---

## 🔐 Firestore Security Rules

Add these rules to your firestore.rules:

```javascript
// CR Chats Collection
match /crChats/{chatId} {
  allow read: if request.auth != null &&
             (request.auth.uid == resource.data.crId ||
              request.auth.uid == resource.data.facultyId);

  allow create: if isActiveCRUser() && isFacultyInList();

  allow update, delete: if request.auth.uid == resource.data.crId ||
                           request.auth.uid == resource.data.facultyId;

  // Messages subcollection
  match /messages/{messageId} {
    allow read: if request.auth != null &&
               (request.auth.uid == get(/databases/$(database)/documents/crChats/$(chatId)).data.crId ||
                request.auth.uid == get(/databases/$(database)/documents/crChats/$(chatId)).data.facultyId);

    allow create, update: if request.auth != null &&
                         (request.auth.uid == get(/databases/$(database)/documents/crChats/$(chatId)).data.crId ||
                          request.auth.uid == get(/databases/$(database)/documents/crChats/$(chatId)).data.facultyId);
  }
}

// Helper functions
function isActiveCRUser() {
  return get(/databases/$(database)/documents/users/$(request.auth.uid)).data.isActive == true &&
         get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role in ['class_representative', 'cr'];
}

function isFacultyInList() {
  let crData = get(/databases/$(database)/documents/users/$(request.auth.uid)).data;
  let facultyData = get(/databases/$(database)/documents/users/$(request.resource.data.facultyId}).data;
  return facultyData.role == 'faculty' &&
         facultyData.isActive == true &&
         facultyData.departmentId == crData.departmentId;
}
```

---

## ✅ Pre-Deployment Checklist

### Backend Setup

- [ ] Create `crChats` collection in Firestore
- [ ] Add `crChats/{chatId}/messages` subcollection indices
- [ ] Update Firestore security rules (see above)
- [ ] Ensure `users` table has `isActive` field for all CRs
- [ ] Verify timetable structure exists: `timetable/{dept}/{year}/{day}/slots`

### Code Integration

- [ ] Copy all 4 new files to correct locations
- [ ] Update CRLoginScreen.js with validation changes
- [ ] Update CRDashboard.js menu items
- [ ] Verify all imports are correct
- [ ] Check for any TypeScript errors (if using TS)

### Testing

- [ ] Test CR login with isActive=false (should fail)
- [ ] Test CR login with missing department (should fail)
- [ ] Test CR login with missing year (should fail)
- [ ] Test CR login with valid data (should succeed)
- [ ] Test faculty list loads with both sources
- [ ] Test real-time update on timetable change
- [ ] Test opening chat with accessible faculty
- [ ] Test sending/receiving messages
- [ ] Test access denied for different department
- [ ] Test access denied for non-active faculty

### Performance

- [ ] Test with 100+ faculty in department
- [ ] Test with large message histories (1000+ messages)
- [ ] Verify real-time listeners cleanup properly
- [ ] Check for memory leaks with repeated screen navigation

---

## 🚀 Deployment Steps

### Step 1: Backup Existing Code

```bash
git commit -am "Pre-CR-implementation backup"
```

### Step 2: Add New Files

- Copy `utils/crFacultyService.js`
- Copy `utils/crChatService.js`
- Copy `screens/CRFacultyListScreen.js`
- Copy `screens/CRChatScreen.js`
- Copy `app/cr-faculty-directory.js`
- Copy `app/cr-chat.js`

### Step 3: Update Existing Files

- Modify `screens/CRLoginScreen.js`
- Modify `screens/CRDashboard.js`

### Step 4: Firestore Setup

- Create `crChats` collection
- Add security rules
- Ensure all CR users have `isActive` field

### Step 5: Test Locally

```bash
npm run start
# Navigate through CR login → Faculty Directory → Chat
```

### Step 6: Deploy to Production

```bash
npm run build
# Deploy to your platform (EAS, APK, etc.)
```

---

## 🔗 Import Examples

### Using Faculty Service

```javascript
import {
  getCombinedFacultyList,
  setupTimetableListener,
  validateFacultyForCR,
} from "../utils/crFacultyService";
```

### Using Chat Service

```javascript
import {
  getOrCreateChat,
  validateChatAccess,
  sendMessage,
  subscribeToMessages,
  getCRChats,
  subscribeToCRChats,
} from "../utils/crChatService";
```

---

## 🐛 Common Issues & Solutions

### Issue: "Department not found" error

**Cause:** CR doesn't have departmentId/departmentName set
**Solution:** Ensure users table has departmentId field populated

### Issue: Messages not syncing

**Cause:** Firestore permissions too restrictive
**Solution:** Update security rules to match example above

### Issue: Faculty list not updating

**Cause:** Timetable listener not properly initialized
**Solution:** Check timetable path: `timetable/{dept}/{year}/{day}/slots`

### Issue: Can't open chat

**Cause:** validateChatAccess failing silently
**Solution:** Check console logs for access denial reason

### Issue: Memory leak on screen unmount

**Cause:** Listeners not cleaned up properly
**Solution:** Ensure all `useEffect` cleanup functions call unsubscribe

---

## 📞 Support

For issues or questions:

1. Check console logs for detailed error messages
2. Verify Firestore collection structure
3. Ensure all required fields are populated in users table
4. Verify Firestore security rules are correctly updated

---

## 📝 Version History

### v1.0 (Current)

- ✅ CR validation with isActive, department, year checks
- ✅ Faculty fetching from two sources
- ✅ Real-time timetable listening
- ✅ 2-way chat with validation
- ✅ Department and year restrictions
- ✅ Read receipts and unread tracking

---

## 🎓 Feature Matrix

| Feature             | File                   | Component                | Status |
| ------------------- | ---------------------- | ------------------------ | ------ |
| CR Validation       | CRLoginScreen.js       | validateCRAccess()       | ✅     |
| Faculty Fetch       | crFacultyService.js    | getCombinedFacultyList() | ✅     |
| Timetable Listening | crFacultyService.js    | setupTimetableListener() | ✅     |
| Faculty Directory   | CRFacultyListScreen.js | FlatList with faculty    | ✅     |
| Chat Creation       | crChatService.js       | getOrCreateChat()        | ✅     |
| Chat Validation     | crChatService.js       | validateChatAccess()     | ✅     |
| Real-Time Chat      | CRChatScreen.js        | subscribeToMessages()    | ✅     |
| Message Sending     | crChatService.js       | sendMessage()            | ✅     |
| Read Receipts       | crChatService.js       | markMessagesAsRead()     | ✅     |

---

**🎉 Implementation Complete!**

All features are ready for deployment. Follow the steps above to integrate and test.
