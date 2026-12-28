x# Examination Student Source of Truth Plan (`examination_session_eligibility`)

> **Status:** Planning / Reference Document Only (Code mein abhi koi change implement nahi kiya gaya hai.)

## 1. Objective

`examination_session_eligibility` ko poore Examination module ke liye **single source of truth** banana — bina naya duplicate student table banaye — taaki:
- Promotion, retention, section change, ya student deactivation ke baad bhi purane/active examination session ka student cohort safe rahe.
- Har module screen (Eligibility, Hall Ticket, Schedule Count, Seat Allocation, Direct Marks, Result, SKU/Dashboard) ek hi student list aur exact same counts dikhaye.

---

## 2. Minimal Schema & Model Changes (Step 1 & 2)

### Table: `examination_session_eligibility`
Sirf **2 naye columns** add honge (kyunki `course_id`, `session_id`, `batch_id`, `term` already `examination_session_term` table mein hain):

1. `examination_session_term_id` (`BIGINT`, initially `allowNull: true`, FK -> `examination_session_term.examination_session_term_id`)
2. `is_active` (`BOOLEAN`, `allowNull: false`, `defaultValue: true`)

### Recommended Index
- `(examination_session_id, examination_session_term_id, is_active)`

### Backfill Plan
- Migration mein purani `examination_session_eligibility` rows ko `students` (`study_batch_id`/`batch_id`, `course_id`, `session_id`, `class_section_term_id` + `student_class_sections_history`) ke through `examination_session_term` se match karke `examination_session_term_id` populate karein (`is_active = true`).

### Model & Associations
- `models/examinationSessionEligibilityModel.js`: Add `examinationSessionTermId` and `isActive`.
- `models/index.js`: Add `examinationSessionEligibilityModel.belongsTo(examinationSessionTermModel, { foreignKey: "examination_session_term_id", as: "examinationSessionTerm" })` and `hasMany` reverse association.

*(Future optional note: Agar aage promotion/ATKT mein `class_section_term_id` bhi snapshot karna ho toh baad mein alag migration se add ho sakta hai.)*

---

## 3. Write / Sync Flow Changes (Step 3)

1. `modules/examination/services/examinationSessionServices.js`
   - `initializeEligibilityRecords`: Har student row mein uske cohort wali `examination_session_term_id` aur `is_active: true` save karein.
   - Purane missing students ko blindly hard-delete karne ke bajaye: agar `student_hall_ticket` ya `student_exam_seat` ban chuka hai toh `is_active = false` karein.
   - `deleteExaminationSessionTerm`: Term unmap/delete se pehle linked `examination_session_eligibility` rows ko cleanly delete/deactivate karein taaki FK error na aaye.
2. `modules/examination/repository/examinationSessionEligibilityRepository.js`
   - `bulkCreateRecords` / `syncEligibilityRecords` / `getEligibilityStatusesMap`: `examinationSessionTermId` aur `isActive` support add karein.
3. Optional Sync Hooks / API:
   - Mid-session naya student admission, section/batch transfer, ya student deactivation (`studentDeactiveRequestService.js`) par `examination_session_eligibility` ko sync / soft-deactivate (`is_active = false`) karein.

---

## 4. Step 4 — Read Queries Shift Checklist (Kis-Kis File & Function Mein Change Hoga)

Neeche woh saari files aur exact functions hain jahan abhi student data `students + class_section_term` (ya alag-alag tables) se aa raha hai, aur jinhe **`examination_session_eligibility (is_active = true)` + `examination_session_term`** par shift karna hoga:

### A. Hall Ticket & Eligibility List
- **`modules/examination/repository/studentHallTicketRepository.js`**
  - `getStudentsByExaminationSessionId`: Abhi base query `students` par hai aur `examination_session_eligibility` optional (`required: false`) hai. Isko flip karke `examination_session_eligibility` (`is_active = true`) + `examination_session_term` ko primary source banayein (`students` + `student_class_sections_history` sirf profile/section info ke liye join hon).

### B. Session Summary, Subject Students & Marks Entry
- **`modules/examination/services/examinationSessionServices.js`**
  - `buildSessionSummary`: `totalStudents` aur `termsList[].studentCount` eligibility snapshot se derive karein jab session created ho.
  - `getMappedSubjectsBySessionAndTerm`: `studentGroups` / `studentCount` lookup mein `examinationSessionId` pass karein taaki eligibility table se count mile.
  - `getExaminationSessionSubjectStudents`: Cohort students aur `totalCohortCount` directly `students` se count karne ke bajaye `examination_session_eligibility` (`is_active = true`) + `examination_session_term` se fetch karein.
  - `saveExaminationSessionSubjectMarks` & `updateExaminationSessionSubjectMarksStatus`: Validate karein ki student is session mein active (`is_active = true`) enrolled hai (especially batch-wide status update mein `batchStudents` query ko eligibility snapshot se lein).

### C. Session SKU Stats & Dashboard Metrics
- **`modules/examination/repository/examinationSessionRepository.js`**
  - `countStudentsAndHallTicketsForScheduleSessionIds`: `is_active: true` filter lagayein aur `students.sessionId` fallback hatayein.
  - `getDashboardOverviewStats`: `studentCountRepository.countTermCohortStudents` ki jagah session-level eligibility count use karein.
- **`modules/examination/repository/coeDashboardRepository.js`**
  - `getOverviewMetrics`, `getSessionBatchMetrics`, `getCriticalActionInputs`, `getOperationalHealthMetrics`: `examinationSessionEligibilityModel` queries mein `isActive: true` filter lagayein.

### D. Slots, Exam Schedule & Seat Allocation
- **`modules/examination/services/examinationSessionSlotServices.js`** & **`modules/examination/repository/examinationSessionSlotRepository.js`**
  - `loadEnrichedSlotSchedules`, `buildUnscheduledSchedules`, `getSubjectWiseStudentCountMap`: Session-aware count (`examinationSessionId` + `batchId` + `term`) use karein instead of raw `countStudentsByBatchAndTermPairs` (`students.batchId` check).
- **`modules/examination/services/examScheduleServices.js`** & **`modules/examination/repository/examScheduleRepository.js`**
  - `resolveScheduleStudentsList`: Seat allocation ke liye students `examination_session_eligibility` (`is_active = true`, matching `examinationSessionId` + `batchId` + `term`) se fetch karein.
  - `getExamScheduleStudents`, `getExamSchedules`, `getExamScheduleById`: Jab `examinationSessionId` available ho toh `studentCount` aur list eligibility snapshot se lein.
  - `findStudentsByBatchAndTerm` / `findStudentsByBatchAndTermPaginated`: Session-scoped variant add karein jo `examination_session_eligibility` + `examination_session_term` use kare.

### E. Shared Student Count Helpers (Keep Non-Exam Callers Safe!)
- **`modules/student/services/studentCountServices.js`** & **`modules/student/repository/studentCountRepository.js`**
  - `countStudentsForTermCohort`, `getStudentCountMapByGroups`, `countStudentsForExamGroup`, `findStudentsForExamGroup`:
    - Note: Ye helpers timetable/academics mein bhi use ho sakte hain. Isliye purane signature ko tode bina jab `group.examinationSessionId` pass ho tab `examination_session_eligibility` (`is_active = true`) + `examination_session_term` path use karein.

### F. Exam Result List, SKU & Generation
- **`modules/examination/services/examResultServices.js`** & **`modules/examination/repository/examResultRepository.js`**
  - `findStudents`, `findOneStudent`, `findApplicableStudentContexts`: Abhi `students` + `class_section_term` (`required: true`) + `student_hall_ticket` use karte hain. Isko `examination_session_eligibility` (`is_active = true`) + `examination_session_term` + `student_hall_ticket` par shift karein taaki promotion ke baad bhi purane session ka result query fail na ho.

### G. Material Bundle Student Counts
- **`modules/examination/services/examRoomMaterialBundleService.js`**
  - `getBundleList` / planned quantity helpers jo `getStudentCountMapByGroups` use karte hain unme `examinationSessionId` pass karein.

### H. Tests
- **`tests/`**:
  - `hallTicket*.test.js`, `examRoom*.test.js`, `examProgressMetricsHallTicketCount.test.js` ko `examination_session_term_id` aur `is_active` ke hisab se update/verify karein.

---

## 5. `POST /examinationSession` Payload Note (Selective Students Option)

- **Current behavior:** `POST /examinationSession` (`modules/examination/routes/examinationSessionRoute.js` -> `createExaminationSession`) naya session create karta hai, `terms: [{ term, batchId, includeElectives, remarks }]` save karta hai, aur un terms ke saare cohort students ko `examination_session_eligibility` mein add karta hai.
- **Selective inclusion/exclusion options:**
  1. **Recommended (Two-Step, Current Payload Unchanged):** Session create par sab students `is_active = true` ke saath add hon, aur baad mein eligibility/session-students UI/API se specific students ko `is_active = false` (exclude) ya extra students ko add kiya jaye.
  2. **Optional Payload Extension (Create Time Filter):** `terms[]` mein optional `studentIds?: number[]` (sirf inhe lo) ya `excludeStudentIds?: number[]` (inko chhod kar baaki sab lo / `is_active = false` rakho) support kiya ja sakta hai bina existing clients ko break kiye.
