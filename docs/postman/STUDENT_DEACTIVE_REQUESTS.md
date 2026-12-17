# Student Deactive Requests — API & Postman Guide

This directory contains the Postman collection and API documentation for the **Student Deactivation / Status Change**, **Library Clearance**, **Fees & Finance 5-Tab Workbench**, **Penalty Decision**, **Record Refund Payment**, and **Admin Final Decision (Option B)** workflows under `/student-deactive-requests`.

- **Postman Collection:** [student-deactive-requests.postman_collection.json](file:///d:/billing_schedule/university-be/docs/postman/student-deactive-requests.postman_collection.json)

---

## 1. Postman Setup & Variables

Import `student-deactive-requests.postman_collection.json` in Postman. The collection uses cookie-based authentication (`Cookie: accessToken={{token}}`) and defines these variables:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `base_url` | `http://localhost:8080` | Backend server base URL |
| `token` | `paste-jwt-access-token-here` | JWT `accessToken` cookie value |
| `studentId` | `42` | Target active student ID |
| `requestId` | `1` | Target `student_deactive_requests.id` |
| `penaltyId` | `1` | Target `student_penalties.id` |
| `libraryBookIssueInventoryItemId` | `301` | Target `library_book_issue_inventory_item.id` |

---

## 2. Database Tables & Workflow Architecture

### Core Tables Used
- `student_deactive_requests`: Request metadata, overall lifecycle status (`PENDING` -> `APPROVED` / `REJECTED`), dates, and Admin `finalDecision`.
- `student_deactive_request_approvals`: Departmental rows (`LIBRARY`, `FINANCE`) with statuses `PENDING`, `IN_PROGRESS`, `ON_HOLD`, `BLOCKED`, `APPROVED`, `REJECTED`, plus `noc_number` and `noc_issued_at`.
- `library_book_inventory` & `library_book_issue_inventory_item`: Tracks issued books, return dates, `return_condition` (`GOOD`, `DAMAGED`, `LOST`), `return_remarks`, and inventory status (`available`, `issued`, `damaged`, `lost`).
- `student_penalties`: Replaces old JSON penalty storage with structured rows storing proposed penalty (`proposed_amount`, `penalty_type`, book link, evidence), `status` (`PENDING`, `APPROVED`, `REJECTED`, `WITHDRAWN`), Finance decision (`approved_amount`, `decision_remarks`, decider audit).
- `student_deactive_finance_settlements`: Persists Finance 5-Tab workbench progress (`workflowStage` 0–4, `maxStage`, checklist flags), policy snapshot, settlement outcome, `final_demand_invoice_id` (unique FK enforcing at most 1 consolidated Demand Invoice per request), execution status (`PAYMENT_RECEIVED`, `REFUND_PENDING`, `REFUND_PAID`, etc.), `paymentReference`, and `refundVoucherNo` (`RV-xxxxxx`).
- `student_deactive_finance_adjustment_lines`: Read-only snapshot of line-item adjustments evaluated from `fee_policy` (`effect = 'refund'`).
- `student_fee_invoice`, `student_fee_invoice_items`, `student_fee_payment`, `payment_item`: Consolidated settlement demand invoices (`is_demand = true`, `status = "generated"`, `student_deactive_request_id`), 1-click demand payment records (`payment_item.itemType = "STUDENT_FEE_INVOICE"`), and old student open invoices marked `payment_status = "settled"` when Financial NOC is issued.

### End-to-End Flow
1. **Submit Request** (`POST /student-deactive-requests`): Creates the request (`CLR-000001`), immediately moves `students.student_status` to `"under_deactive"` (blocking new library book issues while preserving existing pending requests untouched), and creates `LIBRARY` & `FINANCE` pending approvals.
2. **Library Clearance** (`/library*`):
   - Inspect issued books & penalties (`GET /:id/library`).
   - Return issued books (`POST /:id/library/books/return`) with condition `GOOD` / `DAMAGED` / `LOST` and optional `proposedPenaltyAmount`.
   - Add/edit/withdraw penalties in `student_penalties` (`POST` / `PATCH` / `DELETE` `/library/penalties`).
   - Optionally put Library `ON_HOLD` (`POST /:id/library/hold`).
   - Issue Library NOC (`POST /:id/library/issue-noc` -> `NOC-LIB-xxxxxx`) once `pendingBooks === 0` (allowed even while penalties remain `PENDING` for Finance review).
3. **Fees & Finance 5-Tab Workbench** (`/finance*`):
   - Fetch all 5 tabs (`GET /:id/finance`):
     - Tab 1 `financialOverview`
     - Tab 2 `invoicesAndReceipts`
     - Tab 3 `feeAdjustments` (`readOnly: true`, computed from `fee_policy`)
     - Tab 4 `departmentalRecoveries` (`student_penalties`)
     - Tab 5 `finalSettlement`
   - Save progress & toggles (`PATCH /:id/finance/progress`).
   - Optionally put Finance `ON_HOLD` (`POST /:id/finance/hold`).
   - Approve (with optional modified amount + mandatory `remarks`) or Reject `PENDING` penalties in Tab 4 (`PATCH /:id/finance/penalties/:penaltyId/decision`).
   - If net recoverable > 0 (`RECOVERABLE`), generate the single consolidated Demand Invoice (`POST /:id/finance/generate-demand`, `is_demand = true`, `status = "generated"`), then record payment + issue Financial NOC + mark pre-existing open invoices `"settled"` in one click (`POST /:id/finance/demand-payment`), or pay via `POST /studentFeePayment/payment/details` and issue Financial NOC (`POST /:id/finance/issue-noc`).
   - Issue Financial NOC (`POST /:id/finance/issue-noc` -> `NOC-FIN-xxxxxx`) once Library NOC is issued, no `PENDING` penalties remain, and checklist items pass (also marks all pre-existing open student invoices `payment_status = "settled"`).
4. **Admin Final Decision (Option B)** (`PATCH /:id/final-decision`):
   - Once Library NOC & Financial NOC are approved and no `PENDING` penalty exists, Admin approves (`students.student_status` updated from `"under_deactive"` / `"active"` to `"deactive"`) or rejects (any `"under_deactive"` status reverts back to `fromStatus` / `"active"`). Department rejection (`PATCH /:id/approval` with `REJECTED`) also reverts `"under_deactive"` back to `fromStatus` / `"active"`.
5. **Record Refund Payment** (`POST /:id/finance/refund-payment`):
   - After Final Decision (`overallStatus === "APPROVED"`) on `REFUND_PENDING` cases, Accountant records payout reference & date, updating `executionStatus` to `REFUND_PAID` and issuing voucher `RV-xxxxxx` in `student_deactive_finance_settlements` (without writing to `student_fee_payment`).

---

## 3. Endpoint Reference (21 Routes)

### 1. Core Request & Review

0. **`GET /student-deactive-requests/student/:studentId/last-attendance`** — Fetch student's last attendance date (Pre-Fill Form)  
   - **Purpose:** Pre-fills `Last attendance date` (`referenceDateType: "LAST_ATTENDANCE_DATE"`) and `admissionDate` on the Deactivate Student form.  
   - **Returns:** `studentId`, `student`, `admissionDate`, `lastAttendanceDate` (latest date from `ATTENDANCE_PRESENT_STATUSES`), `lastPresentDate`, `lastMarkedDate` (latest non-`Holiday` record), `hasAttendanceRecords`, `lastAttendedRecord`, `lastMarkedRecord`, `summary: { totalMarkedRecords, presentCount, absentCount, holidayCount }`.  
   - **Success (`200`):** `"Student last attendance fetched successfully"`

1. **`POST /student-deactive-requests`** — Submit deactivation request  
   - **Body:** `{ studentId, actionType, toStatus? ("deactive", optional default "deactive"), reason, requestDate?, effectiveDate, referenceDateType?, referenceDate?, remarks?, additionalDetails?, supportingDocuments?, impactAcknowledged? }` (JSON or `multipart/form-data`).  
   - **Side Effect:** Moves student's `student_status` to `"under_deactive"`, blocking new library book issuance (`POST /libraryIssueBook` & adding items via `PATCH /libraryIssueBook`) while permitting book returns. Once finalized by Admin, `student_status` becomes `"deactive"`.  
   - **Success (`201`):** `"Student deactivation request submitted successfully"`

2. **`GET /student-deactive-requests`** — List deactivation requests (role-aware)  
   - **Query:** `page`, `limit`, `studentId`, `actionType`, `department` (`LIBRARY` \| `FINANCE`), `overallStatus`, `approvalStatus` (`PENDING` \| `IN_PROGRESS` \| `ON_HOLD` \| `BLOCKED` \| `APPROVED` \| `REJECTED`), `financeSubStatus` (`Pending Review` \| `Awaiting Departments` \| `Under Review` \| `Awaiting Payment` \| `Ready for Settlement` \| `On Hold` \| `NOC Issued`), `status`, `search`, `fromDate`, `toDate`.  
   - **Role Behavior:**  
     - **Librarian:** includes `libraryKpis: { pending, onHold, nocIssued, total }`  
     - **Accountant:** includes `financeKpis: { pendingReview, awaitingDepartments, readyForSettlement, nocIssued }`, `financeSubStatus`, `operationalReadiness`  
     - **Admin:** includes all approvals, `readyForFinalApproval`, `hasPendingPenalty`, `studentStatusApplied`

3. **`GET /student-deactive-requests/:id`** — Get 4-Tab Review payload  
   - **Returns:** `viewerRole`, `visibleDepartments`, `requestDetails`, `departmentalClearance`, `financialReview`, `activityHistory`.

4. **`GET /student-deactive-requests/single?id={{requestId}}`** — Query-parameter alias for 4-Tab Review.

5. **`PATCH /student-deactive-requests/:id/approval`** — General department approval update  
   - **Body:** `{ status: "IN_PROGRESS"|"ON_HOLD"|"BLOCKED"|"APPROVED"|"REJECTED", department?, remarks?, pendingCount?, dueAmount?, refundableAmount?, referenceNo?, paymentReference?, invoicesReconciled?, releaseDeposit?, futureBillingReviewed?, finalDemandCollected? }` (`remarks` required for `REJECTED` and `ON_HOLD`).

6. **`PATCH /student-deactive-requests/:id/final-decision`** — Admin Final Decision (Option B)  
   - **Body:** `{ decision: "APPROVED"|"REJECTED", remarks? }` (`remarks` required on `REJECTED`).  
   - **Success (`200`):** `"Student deactivation request APPROVED successfully"` / `"Student deactivation request REJECTED successfully"`

---

### 2. Library Clearance

7. **`GET /student-deactive-requests/:id/library?showResolved=false`** — Fetch Library clearance workspace  
   - **Success (`200`):** `"Library clearance details fetched successfully"`  
   - **Returns:** `requestId`, `clearanceRef`, `overallStatus`, `actionType`, `toStatus`, `student`, `clearance`, `bookMetrics`, `books`, `penaltySummary`, `penalties`.

8. **`POST /student-deactive-requests/:id/library/books/return`** — Record book return  
   - **Body:** `{ libraryBookIssueInventoryItemId? | inventoryId?, returnDate?, returnCondition: "GOOD"|"DAMAGED"|"LOST", remarks?, proposedPenaltyAmount?, penaltyReason? }` (`remarks` required for `DAMAGED` or `LOST`).  
   - **Success (`200`):** `"Book return recorded successfully"`

9. **`POST /student-deactive-requests/:id/library/penalties`** — Add Library penalty  
   - **Body:** `{ penaltyType: "Damaged book"|"Lost book"|"Overdue fine"|"Damage to library property"|"Other", libraryBookIssueInventoryItemId?, inventoryId?, amount, reason, supportingEvidence? }` (JSON or `multipart/form-data`; book identifier required for first 3 types).  
   - **Success (`201`):** `"Library penalty added successfully"`

10. **`PATCH /student-deactive-requests/:id/library/penalties/:penaltyId`** — Update `PENDING` Library penalty  
    - **Body:** `{ penaltyType?, libraryBookIssueInventoryItemId?, inventoryId?, amount?, reason?, supportingEvidence? }` (JSON or `multipart/form-data`).  
    - **Success (`200`):** `"Library penalty updated successfully"`

11. **`PATCH /student-deactive-requests/:id/library/penalties/:penaltyId/withdraw`** — Withdraw `PENDING` Library penalty  
    - **Success (`200`):** `"Library penalty withdrawn successfully"`

12. **`DELETE /student-deactive-requests/:id/library/penalties/:penaltyId`** — `DELETE` alias to withdraw `PENDING` Library penalty  
    - **Success (`200`):** `"Library penalty withdrawn successfully"`

13. **`POST /student-deactive-requests/:id/library/hold`** — Put Library clearance `ON_HOLD`  
    - **Body:** `{ remarks }` (required)  
    - **Success (`200`):** `"Library clearance placed on hold successfully"`

14. **`POST /student-deactive-requests/:id/library/issue-noc`** — Issue Library NOC (`NOC-LIB-xxxxxx`)  
    - **Body:** `{ remarks? }`  
    - **Success (`200`):** `"Library NOC issued successfully"`

---

### 3. Fees & Finance (5-Tab & Refund)

15. **`GET /student-deactive-requests/:id/finance`** — Fetch Finance 5-Tab workspace  
    - **Success (`200`):** `"Finance clearance workspace fetched successfully"`  
    - **Returns:** `workflowState`, `financialOverview`, `invoicesAndReceipts`, `feeAdjustments` (`readOnly: true`), `departmentalRecoveries`, `finalSettlement`.

16. **`PATCH /student-deactive-requests/:id/finance/progress`** — Save Finance workbench progress  
    - **Body:** `{ workflowStage? (0-4), maxStage? (0-4), invoicesReconciled?, releaseDeposit?, futureBillingReviewed?, finalDemandCollected?, paymentReference? }`  
    - **Success (`200`):** `"Finance clearance progress saved successfully"`

17. **`POST /student-deactive-requests/:id/finance/hold`** — Put Finance clearance `ON_HOLD`  
    - **Body:** `{ remarks }` (required)  
    - **Success (`200`):** `"Finance clearance placed on hold successfully"`

18. **`PATCH /student-deactive-requests/:id/finance/penalties/:penaltyId/decision`** — Approve/Modify or Reject `PENDING` penalty (Tab 4)  
    - **Body:** `{ decision: "APPROVED"|"REJECTED", approvedAmount?, remarks? }` (`remarks` required if `REJECTED` or if `approvedAmount !== proposedAmount`; `approvedAmount > 0` required on `APPROVED`).  
    - **Success (`200`):** `"Penalty APPROVED successfully"` / `"Penalty REJECTED successfully"`

18a. **`POST /student-deactive-requests/:id/finance/generate-demand`** — Generate 1 Consolidated Demand Invoice (`is_demand = true`)  
    - **Body (all optional):** `{ feeTypeCatalogId?, createDate? ("YYYY-MM-DD"), dueDate? ("YYYY-MM-DD"), invoicesReconciled?, futureBillingReviewed?, releaseDeposit? }`  
    - **Guards:** Library NOC approved, no `PENDING` penalties remain, recoverable `netAmount > 0`, and no demand invoice already generated for this request (`409` if already exists). Auto-resolves/creates `"Settlement Demand"` fee catalog when `feeTypeCatalogId` is omitted.  
    - **Success (`201`):** `"Settlement demand invoice generated successfully"` (returns Finance workspace + `demandInvoice`)

18b. **`POST /student-deactive-requests/:id/finance/demand-payment`** — 1-Click Demand Payment + Issue Financial NOC + Settle Old Open Invoices  
    - **Body (all optional):** `{ amount?, paymentMethod? ("credit_card"|"bank_transfer"|"cash"|"cheque", default "cash"), paymentDate? ("YYYY-MM-DD"), paymentReference?, referenceNumber?, transactionId?, receivedBy?, remark?, remarks?, issueNoc? (boolean, default true) }`  
    - **Behavior:** Atomically creates `student_fee_payment` + `payment_item` (`STUDENT_FEE_INVOICE`), marks demand invoice `paymentStatus = "paid"`, updates `settlement.finalDemandCollected = true`, and when `issueNoc !== false` issues `NOC-FIN-xxxxxx` (`executionStatus = "PAYMENT_RECEIVED"`) and sets pre-existing open invoices (`isDemand = false`, `paymentStatus IN ("unpaid", "partial")`) to `"settled"`.  
    - **Success (`200`):** `"Demand payment recorded and Financial NOC issued successfully"` (or `"Demand payment recorded successfully"` when `issueNoc: false`; returns Finance workspace, `demandInvoice`, and `paymentTransaction`)

19. **`POST /student-deactive-requests/:id/finance/issue-noc`** — Issue Financial NOC (`NOC-FIN-xxxxxx`)  
    - **Body:** `{ invoicesReconciled?, releaseDeposit?, futureBillingReviewed?, finalDemandCollected?, paymentReference?, referenceNo?, remarks? }`  
    - **Guards:** For `RECOVERABLE` outcomes (`netPayable > 0`), requires `finalDemandInvoiceId` to be generated and fully `paid`. On success, marks all pre-existing open invoices (`isDemand = false`, `paymentStatus IN ("unpaid", "partial")`) as `paymentStatus = "settled"`.  
    - **Success (`200`):** `"Financial NOC issued successfully"`

20. **`POST /student-deactive-requests/:id/finance/refund-payment`** — Accountant Record Refund Payment  
    - **Body:** `{ paymentReference, paymentDate }` (`paymentDate` in `YYYY-MM-DD`, not in future).  
    - **Success (`200`):** `"Refund payment recorded successfully"` (includes `refundVoucher: { voucherNo: "RV-000001", ... }`)

### 4. Updated Invoice & Payment Endpoints (Demand / Settled Support)

- **`GET /studentFeeInvoice/all`** — Supports optional query filters `?isDemand=true|false` and `?status=settled` (`unpaid|partial|paid|settled`). Each invoice item returns `isDemand` and `studentDeactiveRequestId`; `summary` includes `settledInvoicesCount`.
- **`GET /studentFeeInvoice?studentId=...`** — Supports optional `?isDemand=true|false` filter and includes `isDemand` and `studentDeactiveRequestId` on each item.
- **`GET /studentFeePayment/payment/details`** — Excludes `"settled"` invoices and includes `isDemand` and `studentDeactiveRequestId` on returned invoices.
- **`POST /studentFeePayment/payment/details`** — Rejects payments targeting `"settled"` invoices (`400`) and automatically syncs `student_deactive_finance_settlements` (`finalDemandCollected = true`, `paymentReference`) when an `is_demand = true` invoice becomes `"paid"`.
