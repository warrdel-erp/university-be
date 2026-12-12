# Student Lifecycle Deactivation Module — Issue Tracker & Fix Roadmap

**Reference Prototype:** `c:\Users\manis\Downloads\canded_student_lifecycle_final.html`  
**Backend Repo:** `d:\billing_schedule\university-be`  
**Frontend Repo:** `d:\office project\university-fe`  
**Status Legend:** `[ ]` Pending · `[~]` In Progress · `[x]` Fixed & Verified

---

## Completed Prerequisites (Already Fixed)
- `[x]` **Student Status DB ENUM + Constants Extended:** Added 8 new lifecycle statuses (`Admission Cancelled`, `Withdrawn`, `Discontinued`, `Transferred Out`, `On Academic Break`, `Suspended`, `Terminated`, `Deceased`) via migration `20261212021000-extend-student-status-lifecycle-enum.cjs` and `constant.js`.
- `[x]` **`GET /options/studentFilters` 500 Fixed:** Restored missing `STUDENT_STATUS_OPTIONS` import in `modules/shared/services/optionsServices.js`.
- `[x]` **Role Permissions Synced in DB:** Synced `STATUS_CHANGE_REQUESTS_*` permissions for `LIBRARIAN`, `ACCOUNTANT`, and `CLIENT_ADMIN` across active universities via migration `20261212080500-sync-status-change-requests-system-role-permissions.cjs`.

---

## Priority 1 — Critical Clearance & Live Data Bugs

### [x] Issue #1 — Stale Snapshot vs Live Data (`liveCheck` / `liveFinanceSnapshot` Unused in FE)
- **Severity:** Critical
- **Problem:**
  - Request creation (`createStudentDeactiveRequest`) saves an initial `cycle_snapshot_json` on `student_deactive_request_approvals`.
  - On `GET /student-deactive-requests/:id`, Backend already re-queries live DB via `fetchStudentDepartmentSnapshots` and returns fresh data in `departmentalClearance.liveCheck` (`liveCheck.library`, `liveCheck.finance`) and `financialReview.liveFinanceSnapshot` (`studentDeactiveRequestService.js` L1035–L1172).
  - **Bug:** Frontend (`ReviewLifecycleRequestDrawer.jsx` L855, L926–L1054) ignores `liveCheck` and `liveFinanceSnapshot` completely and only renders the frozen creation-time `cycleSnapshotJson` and `financialReview.financeSnapshot`.
  - **Result:** If a student issues/returns a book or pays/generates a fee invoice **after** the deactivation request was created, Librarian and Accountant still see the old stale counts/tables in the Review drawer.
- **Solution Plan:**
  1. **FE (`ReviewLifecycleRequestDrawer.jsx`):** While approval/request is non-final (`PENDING`, `IN_PROGRESS`, `BLOCKED`, `RETURNED`), display `departmentalClearance.liveCheck` (`library` / `finance`) and `financialReview.liveFinanceSnapshot` as the primary live data (optionally showing initial request-time snapshot separately for audit comparison), and add a **"Refresh Live Status"** button inside the drawer (`fetchReview()`).
  2. **BE (`updateStudentDeactiveApprovalStatus`):** Whenever a department saves `APPROVED` (or updates clearance), re-fetch `fetchStudentDepartmentSnapshots` inside the DB transaction and update `cycleSnapshotJson`, `pendingCount`, `dueAmount`, `refundableAmount` with verified live data (or server-calculated figures) so the finalized DB record always reflects true state at clearance time.

---

### [x] Issue #2 — Library Clearance (`APPROVED`) Allowed Even When Books Are Issued
- **Severity:** Critical
- **HTML Prototype Rule:** `canded_student_lifecycle_final.html` (L106, L114, L126): `pending = d.books.filter(b => b.state === 'Issued').length`. If `pending > 0`, `Issue NOC` / `Preview NOC` is disabled and `issue51()` refuses to proceed (`if (d.books.some(b => b.state === 'Issued')) return`).
- **Problem:**
  - **BE (`studentDeactiveRequestService.js` L761–889):** When `targetDepartment === "LIBRARY"` and `body.status === "APPROVED"`, Backend does **not** check `findIssuedBooksForStudent` (`live activeBooksCount > 0`) or `pendingCount === 0`. It returns `200 OK` and approves Library even if the student still holds issued books.
  - **FE (`ReviewLifecycleRequestDrawer.jsx` L73–85, L170–179, L310–314):** `DepartmentApprovalPanel` defaults `status` to `"APPROVED"` and neither disables the `"APPROVED"` option nor disables `"Save LIBRARY Status"` when `activeBooksCount > 0` / `pendingCount > 0`.
  - **Final Decision Gap (`finalizeStudentDeactiveRequest`, L1394–1431):** Admin final approval does not re-check whether a student checked out a new book *after* Library clearance was granted.
- **Solution Plan:**
  1. **BE:** In `updateStudentDeactiveApprovalStatus`, when `targetDepartment === "LIBRARY"` and `body.status === "APPROVED"`, query live `findIssuedBooksForStudent` inside the transaction; if `issuedBooks.length > 0`, throw `400` (`"Cannot approve LIBRARY clearance while student has N active issued book(s). Return books first or mark IN_PROGRESS/BLOCKED."`). Sync `pendingCount = 0` and fresh `cycleSnapshotJson`.
  2. **BE (Final Check):** In `finalizeStudentDeactiveRequest` (`decision === "APPROVED"`), re-check live issued books (and live unpaid dues) or block/require re-clearance if new active books appeared after department clearance.
  3. **FE:** Disable `"APPROVED"` option (and show warning alert) in `DepartmentApprovalPanel` whenever live `liveCheck.library.allBooksReturned === false` (`activeBooksCount > 0`), and do not default the select to `"APPROVED"` when blocked.

---

### [x] Issue #3 — Finance Clearance (`APPROVED`) Allowed With Unpaid Dues / Missing Reference & Default Dropdown Bug
- **Severity:** Critical
- **HTML Prototype Rule:** `canded_student_lifecycle_final.html` (L85, L156–L161, L196): Finance cannot submit NOC unless `readyOps(r)` is true, reconciliation checkboxes (`checked`, `future`) are ticked, and if `net > 0`, payment mode + receipt reference (`f.ref`) are provided.
- **Problem:**
  - **BE (`studentDeactiveRequestService.js` L823–838):** Backend correctly blocks `FINANCE` `APPROVED` until `LIBRARY === "APPROVED"` and `penaltyApprovalStatus !== "PENDING"`. However, once Library is cleared, BE does **not** check live `findGeneratedInvoicesForStudent` (`pendingDueAmount > 0` / `unpaidInvoicesCount > 0`), nor does it require `referenceNo` when dues/recoveries/refunds exist.
  - **FE (`ReviewLifecycleRequestDrawer.jsx` L68–85, L170–186):**
    - `financeBlockedByOps` only checks Library readiness — it does **not** block `APPROVED` when live `pendingDueAmount > 0` / `unpaidInvoicesCount > 0`.
    - Even when `financeBlockedByOps === true` (so `"APPROVED"` option is disabled), `defaultValues.status` (L75) still initializes to `"APPROVED"`, putting the form in an invalid default state where clicking Save can submit a disabled option value!
- **Solution Plan:**
  1. **BE:** In `updateStudentDeactiveApprovalStatus` for `targetDepartment === "FINANCE"` and `body.status === "APPROVED"`, run live `fetchStudentDepartmentSnapshots` (`includeFinance: true`) inside the transaction and verify `allDuesCleared` (`pendingDueAmount === 0 && unpaidInvoicesCount === 0`) — or verified settled recovery/waiver state once adjustments/payments are reconciled — and require non-empty `referenceNo` if financial settlement / recovery / refund occurred.
  2. **FE:** If `financeBlockedByOps` OR `!liveCheck.finance.allDuesCleared`, disable `"APPROVED"`, switch default form `status` to `"IN_PROGRESS"` (instead of `"APPROVED"`), and display an explicit banner explaining the remaining pending fee dues / Library blocker.

---

## Priority 2 — High-Impact Logic & DB Query Bugs

### [x] Issue #4 — Library Penalty State & `dueAmount` Overwrite Bug (BE + FE)
- **Severity:** High
- **Problem:**
  - **BE (`studentDeactiveRequestService.js` L654–754, L855–868):**
    - If Librarian proposes a penalty while `status = "IN_PROGRESS"` and later submits `status = "APPROVED"` without re-sending `penalties` (e.g., FE sends `{ clearedBooks, waivedAmount: 0 }` and `dueAmount: 0`), `dueAmount` on the approval row gets overwritten to `0` even if Admin already `APPROVED` a penalty (`approvedPenaltyTotal > 0`)!
    - Also, Librarian can mark `LIBRARY` `status = "APPROVED"` at the exact same time as adding a `PENDING` penalty (leaving `LIBRARY = APPROVED` while `penaltyApprovalStatus = PENDING`; only `FINANCE` checks it later). Decide clearly whether adding a `PENDING` penalty forces `IN_PROGRESS`/`BLOCKED` until Admin decides OR keep `FINANCE` blocked cleanly without corrupting `dueAmount`.
  - **FE (`ReviewLifecycleRequestDrawer.jsx` L62, L73–85, L124–129):**
    - `const [penalties, setPenalties] = useState([]);` never hydrates from `approval.settlementDataJson?.penalties` when re-opening an `IN_PROGRESS` / `BLOCKED` request!
    - Saving without new local items replaces `settlementDataJson` with `{ clearedBooks, waivedAmount: 0 }`, losing visibility/sync with existing penalties.
- **Solution Plan:**
  1. **BE:** Preserve `approvedPenaltyTotal` / `totalProposedPenalty` in `dueAmount` inside `mergeLibraryPenaltySettlement` instead of letting client `dueAmount: 0` overwrite decided penalties; enforce consistent rule for `LIBRARY` status when `penalties` are `PENDING`.
  2. **FE:** Hydrate existing `approval.settlementDataJson?.penalties` in `DepartmentApprovalPanel` (read-only if already `APPROVED`/`REJECTED` by Admin), show current `penaltyApprovalStatus` badge, and prevent wiping existing `dueAmount` / penalties on update.

---

### [x] Issue #5 — Finance Snapshot Query Gaps (`billing_schedule_items.status` & `fee_type_catalog.refundable`)
- **Severity:** High
- **Observed in Live DB (`production_univeristy1_db`):**
  1. **`findUnbilledSchedulesForBatch` (`studentDeactiveRequestRepository.js` L286):** Queries `status: { [Op.in]: ["pending", "scheduled"] }`. In live DB, `billing_schedule_items.status` has counts `billed: 6`, `pending: 1`, `published: 3` (`"scheduled"` doesn't even appear, while `"published"` items that are not yet invoiced for this student are ignored!).
  2. **`refundableDepositTotal` / `refundableDepositPaid` (`studentDeactiveRequestService.js` L104):** Checks `if (item.feeTypeCatalog?.refundable)`. In live DB `fee_type_catalog`, **all 7 rows** (including `Caution Money`, `fee_type_catalog_id: 2`) currently have `refundable: null`! So `Caution Money` calculates as `₹0` refundable deposit unless `fee_type_catalog.refundable` is set to `1`.
- **Solution Plan:**
  1. Confirm expected lifecycle of `billing_schedule_items.status` (`"pending"` vs `"published"` vs `"billed"`) and include `"published"` (when `fee_plan_item.publish_status = "published"` and not in `billedScheduleIds`) in `findUnbilledSchedulesForBatch` so unbilled future published demands aren't missed.
  2. Verify whether `fee_type_catalog.refundable` should be updated in Fee Catalog data/UI (e.g., `Caution Money -> refundable = 1`) and document/seed or handle default fallback cleanly if needed.

---

## Priority 3 — Frontend UI & Form Bugs

### [ ] Issue #6 — Editable Snapshot Numeric Fields & `PenaltyDecisionCard` Key Bug
- **Severity:** Medium
- **Problem:**
  - **FE (`ReviewLifecycleRequestDrawer.jsx` L188–210):** `pendingCount`, `dueAmount`, and `refundableAmount` are rendered as editable `<RHFInput type="number">` inputs (`DepartmentApprovalPanel`), allowing reviewers to manually overwrite system counts/amounts (`dueAmount = 0`, `pendingCount = 0`) and send arbitrary numbers to BE.
  - **BE (`studentDeactiveRequestRoute.js` L169–180):** Accepts client-supplied `pendingCount`, `dueAmount`, `refundableAmount` blindly without deriving/verifying against live DB + approved penalties.
  - **FE (`ReviewLifecycleRequestDrawer.jsx` L386):** `PenaltyDecisionCard` uses `rowKey="reason"`, which causes React key collisions if two penalty items share the same reason (BE generates unique `ref` e.g. `PN-001`).
- **Solution Plan:**
  1. Make `pendingCount`, `dueAmount`, and `refundableAmount` **read-only / system-derived** (or restricted to validated settlement fields with live DB verification on BE).
  2. Change `PenaltyDecisionCard` `rowKey="ref"` (with safe fallback index if missing).

---

### [x] Issue #7 — Future Schedules Table Column & `rowKey` Mismatch
- **Severity:** Medium
- **Problem (`ReviewLifecycleRequestDrawer.jsx` L630–646, L991–1000):**
  - `scheduleColumns` reads `accessor: "dueDate"` / `row.dueDate` (always displays `—`), whereas BE (`buildFinanceCycleSnapshot` L145) returns **`plannedDate`**.
  - `<DynamicTable>` uses `rowKey="id"`, whereas BE returns **`billingScheduleItemId`**.
- **Solution Plan:**
  - Update `scheduleColumns` to read `row.plannedDate || row.dueDate`, and change `<DynamicTable rowKey="billingScheduleItemId" />`.

---

### [ ] Issue #8 — Loading Role Flash & Inbox Table Department Status Badge
- **Severity:** Medium
- **Problem:**
  - **`ReviewLifecycleRequestDrawer.jsx` (L485, L518–519):** Before `getStudentDeactiveRequestReview` responds (`reviewData` is `null`), `viewerRole` falls back to `"ADMIN"`, briefly showing Admin `"Approve & Apply Status"` / `"Final Reject"` footer buttons to `LIBRARIAN` / `ACCOUNTANT` users while loading.
  - **`StatusChangeRequests.jsx` (L240–267):** For non-Admin users (`LIBRARIAN` / `ACCOUNTANT`), the table status column displays only `row.overallStatus` (e.g. `PENDING` even after the user already approved their department's row) instead of showing `row.myApproval?.status`.
  - **`ReviewLifecycleRequestDrawer.jsx` (L867 vs `studentDeactiveRequestService.js` L795 & L1347):** FE checks `["PENDING", "RETURNED"].includes(overallStatusUpper)`, whereas BE only permits updates/finalization when `overallStatus === "PENDING"` (`"RETURNED"` is rejected with 400).
- **Solution Plan:**
  1. Pass `viewerRole` from `StatusChangeRequests` (or wait until `!isLoading("inline") && reviewData`) before rendering Admin footer/decision controls.
  2. ~~In `StatusChangeRequests.jsx`, render `row.myApproval?.status` for scoped department reviewers.~~ *(Fixed & verified: `LIBRARIAN`/`ACCOUNTANT` now see their own department status in the inbox column.)*
  3. Align `"PENDING"` / `"RETURNED"` status handling cleanly between BE and FE.

---

## Priority 4 — HTML Prototype Feature Parity (Interactive Clearance Enhancements)

### [ ] Issue #9 — Library Book Return Action & 5-Step Finance Settlement Parity
- **Severity:** Enhancement / Feature Parity (`canded_student_lifecycle_final.html` L101–197)
- **Missing vs HTML Prototype:**
  1. **Library Inline Action:** HTML lets Librarian click **Return** (or report Lost/Damaged penalty) per issued book directly inside the Review modal, updating pending count before unlocking `Issue NOC`. Currently FE only shows a read-only table snapshot (Librarian has to go to Library Return screen separately, and drawer won't update without Refresh).
  2. **Finance Settlement & Adjustments:** HTML computes Net Payable / Net Refundable dynamically from:
     - Paid vs Unpaid Posted Invoices
     - Policy Fee Adjustments (e.g., 50% tuition adjustment / custom waiver/retention on withdrawal/cancellation)
     - Separate **Caution Money Deposit Release** toggle
     - Approved **Departmental Recoveries** (e.g., Library penalty deduction)
     - Required confirmation checkboxes (`Reconciled invoices, payments & deposits` + `Future billing reviewed`)
     - Payment Mode + Receipt Reference enforcement when `Net Payable > 0`.
- **Solution Plan (Optional / Pick after Priority 1–3):**
  - Decide whether to keep current Library Return module separate (with **"Refresh Live Check"** + link to Library Return / Fee Payment pages inside Review Drawer) OR expose inline return/settlement adjustment APIs directly inside the Review Drawer to match HTML 1:1.

---

## Recommended Fix Order (Line by Line)
1. ~~**Step 1 — Live Data Sync & Display:** Issue #1~~ *(Done & verified)*
2. ~~**Step 2 — Library Book Block:** Issue #2~~ *(Done & verified)*
3. ~~**Step 3 — Finance Dues & Default Status Block:** Issue #3~~ *(Done & verified)*
4. ~~**Step 4 — Penalty & `dueAmount` Overwrite + Hydrate UI:** Issue #4~~ *(Done & verified)*
5. ~~**Step 5 — Finance Queries (`published` schedules & `refundable` Caution Money):** Issue #5~~ *(Done & verified)*
6. **Step 6 — FE Table, Read-Only Computed Inputs & UX Polish:** Issue #6 + ~~Issue #7~~ *(Done)* + Issue #8
7. **Step 7 — Prototype Parity Features (Return / Fee Adjustments / Reconciliation Checkboxes):** Issue #9 (as needed)
