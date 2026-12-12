# Student Deactive Requests APIs

Postman collection: `docs/postman/student-deactive-requests.postman_collection.json`

Provides endpoints for submitting student deactivation requests, fetching role-filtered department clearance queues (`LIBRARIAN` -> `LIBRARY`, `ACCOUNTANT` -> `FINANCE`, `ADMIN`/`CLIENT_ADMIN` -> all), viewing the role-scoped 4-tab Review payload, processing department clearances (with Library-first / Fee & Finance-last enforcement and Library penalty proposals), deciding department penalties (Admin), and executing the final deactivation decision (Option B — updates `students.student_status` only at final Admin approval).

| | |
|---|---|
| **Auth** | Cookie `accessToken={{token}}` Required (`userAuth` + `checkAccessAny`) |
| **Base URL** | `{{baseurl}}` (default `http://localhost:8080`) |
| **Mount Path** | `/student-deactive-requests` |

### Headers (all endpoints)

| Header | Required | Description |
|---|---|---|
| Cookie | Yes | `accessToken={{token}}` |
| Content-Type | Yes (for `POST`, `PATCH`) | `application/json` or `multipart/form-data` (`POST` only) |
| Accept | Yes | `application/json` |

---

## 1. Submit Student Deactivation Request

* **API Name:** Submit Student Deactivation Request
* **HTTP Method:** `POST`
* **Endpoint:** `/student-deactive-requests`
* **Authentication:** Cookie `accessToken` Required (`STATUS_CHANGE_REQUESTS_CREATE`, `STUDENT_LIST_EDIT`, or `ADD_STUDENT`)
* **Description:** Creates a new student deactivation request in `student_deactive_requests` (`overallStatus = "PENDING"`) along with two independent rows in `student_deactive_request_approvals` (`LIBRARY` and `FINANCE`). Captures live snapshots of issued/overdue library books and generated fee invoices / future unposted billing schedules without immediately modifying `students.student_status`.

### Request Body (`application/json` or `multipart/form-data`)

```json
{
  "studentId": 42,
  "actionType": "WITHDRAW",
  "toStatus": "Left Student",
  "reason": "Personal reasons",
  "requestDate": "2026-12-10",
  "effectiveDate": "2026-12-15",
  "referenceDateType": "LAST_ATTENDANCE_DATE",
  "referenceDate": "2026-12-09",
  "remarks": "Student submitted withdrawal application",
  "additionalDetails": {
    "withdrawalApplicationReference": "WD-2026-101",
    "applicationReference": "APP-2026-44",
    "receivingOfficer": "Registrar Office"
  },
  "supportingDocuments": [
    {
      "fileName": "withdrawal_letter.pdf",
      "fileUrl": "https://warrdel-erp.s3.amazonaws.com/university/dev/withdrawal_letter.pdf"
    }
  ],
  "impactAcknowledged": true
}
```

### Field Documentation

| Field | Type | Required | Nullable | Default | Description |
|---|---|---|---|---|---|
| `studentId` | Integer | Yes | No | — | Target active student ID |
| `actionType` | String (max 50) | Yes | No | — | UI action label/code (e.g. `WITHDRAW`, `CANCEL_ADMISSION`, `DISCONTINUE`, `TRANSFER_OUT`, `SUSPEND`, `DEACTIVATE`) |
| `toStatus` | Enum | Yes | No | — | Target `students.student_status` value (must not be `active`) |
| `reason` | String (max 255) | Yes | No | — | Deactivation reason |
| `requestDate` | String (`YYYY-MM-DD`) | No | No | Today | Request submission date |
| `effectiveDate` | String (`YYYY-MM-DD`) | Yes | No | — | Effective date of deactivation |
| `referenceDateType` | Enum | No | Yes | `null` | Type of `referenceDate` |
| `referenceDate` | String (`YYYY-MM-DD`) | No | Yes | `null` | Attendance/review/return/death date |
| `remarks` | String | No | Yes | `null` | Request remarks |
| `additionalDetails` | Object / JSON string | No | Yes | `null` | Action-specific metadata |
| `supportingDocuments` | Array / JSON string | No | Yes | `null` | Document list or uploaded files via `multipart/form-data` |
| `impactAcknowledged` | Boolean | No | No | `false` | Impact review confirmation flag |

### Enums

* **`toStatus`**: `Cancel Student`, `Left Student`, `Long Absent`, `Non Attendant`, `deactive`, `transferred`, `graduated`, `Admission Cancelled`, `Withdrawn`, `Discontinued`, `Transferred Out`, `On Academic Break`, `Suspended`, `Terminated`, `Deceased`
* **`referenceDateType`**: `LAST_ATTENDANCE_DATE`, `EXPECTED_RETURN_DATE`, `REVIEW_DATE`, `DATE_OF_DEATH`
* **`overallStatus`**: `PENDING`, `RETURNED`, `APPROVED`, `REJECTED`, `CANCELLED`
* **`department`**: `LIBRARY`, `FINANCE`
* **`approvalStatus`**: `PENDING`, `IN_PROGRESS`, `BLOCKED`, `APPROVED`, `REJECTED`

### Conditional Fields

* `referenceDateType`: Required when `referenceDate` is provided.

### Success Response (`201 Created`)

```json
{
  "success": true,
  "message": "Student deactivation request submitted successfully",
  "data": {
    "id": 1,
    "universityId": 4,
    "instituteId": 10,
    "campusId": 2,
    "studentId": 42,
    "student": {
      "studentId": 42,
      "name": "Aarav Sharma",
      "scholarNumber": "STU-2026-0042",
      "studentStatus": "active"
    },
    "actionType": "WITHDRAW",
    "fromStatus": "active",
    "toStatus": "Left Student",
    "reason": "Personal reasons",
    "requestDate": "2026-12-10",
    "effectiveDate": "2026-12-15",
    "overallStatus": "PENDING",
    "approvals": [
      {
        "id": 1,
        "department": "LIBRARY",
        "status": "PENDING",
        "pendingCount": 1,
        "dueAmount": 0,
        "refundableAmount": 0,
        "cycleSnapshotJson": {
          "activeBooksCount": 1,
          "overdueBooksCount": 1,
          "books": []
        }
      },
      {
        "id": 2,
        "department": "FINANCE",
        "status": "PENDING",
        "pendingCount": 1,
        "dueAmount": 40000,
        "refundableAmount": 12000,
        "cycleSnapshotJson": {
          "postedTotal": 100000,
          "paidTotal": 60000,
          "pendingDueAmount": 40000,
          "unpaidInvoicesCount": 1,
          "futureUnpostedCount": 1,
          "futureUnpostedTotal": 50000
        }
      }
    ]
  }
}
```

---

## 2. Get Student Deactive Requests (Role-Based)

* **API Name:** Get Student Deactive Requests (Role-Based)
* **HTTP Method:** `GET`
* **Endpoint:** `/student-deactive-requests`
* **Authentication:** Cookie `accessToken` Required (`STATUS_CHANGE_REQUESTS`, `STATUS_CHANGE_REQUESTS_SIDEBAR`, `STATUS_CHANGE_REQUESTS_VIEW`, `STATUS_CHANGE_REQUESTS_CREATE`, `STATUS_CHANGE_REQUESTS_APPROVAL`, `STATUS_CHANGE_REQUESTS_PENALTY_DECISION`, `STATUS_CHANGE_REQUESTS_FINAL_DECISION`, `STUDENT_LIST_EDIT`, `ADD_STUDENT`, `BOOK_ISSUE`, `RETURN_BOOK`, `LIBRARY_CREATION`, `CATALOGUE`, `FEES_INVOICE`, `STUDENT_FEE_PAYMENTS`, `FEES_PLAN`, `FEES_TYPE`, or `STUDENT_LIST`)
* **Description:** Fetches deactivation requests tailored to the caller's active role:
  * **`LIBRARIAN` (`SYS_LIBRARIAN`)**: Sees only `LIBRARY` approval items (`visibleDepartments: ["LIBRARY"]`, `myApproval` populated, `FINANCE` details hidden).
  * **`ACCOUNTANT` (`SYS_ACCOUNTANT`)**: Sees only `FINANCE` approval items (`visibleDepartments: ["FINANCE"]`, `myApproval` populated, `LIBRARY` book snapshots hidden) plus `operationalReadiness` (`libraryStatus`, `penaltyApprovalStatus`, `approvedPenaltyTotal`, `operationalCleared`) indicating whether Library clearance is finished so Finance can finalize.
  * **`ADMIN` / `CLIENT_ADMIN` (`SYS_CLIENT_ADMIN` / `UNIVERSITY` scope)**: Sees all requests with both `LIBRARY` and `FINANCE` approvals, plus `readyForFinalApproval`, `hasPendingPenalty`, and `studentStatusApplied`.

### Query Parameters

| Name | Type | Required | Default | Description |
|---|---|---|---|---|
| `page` | Integer | No | `1` | Page number |
| `limit` | Integer | No | `20` | Items per page (`1`-`100`) |
| `status` | Enum | No | — | Filters department status for Librarian/Accountant or `overallStatus` (or approval status when `department` is specified) for Admin |
| `overallStatus` | Enum | No | — | Filter by `overall_status` (`PENDING`, `RETURNED`, `APPROVED`, `REJECTED`, `CANCELLED`) |
| `approvalStatus` | Enum | No | — | Filter by department approval `status` (`PENDING`, `IN_PROGRESS`, `BLOCKED`, `APPROVED`, `REJECTED`) |
| `department` | Enum | No | — | Admin filter (`LIBRARY` or `FINANCE`). Returns `403` if Librarian/Accountant requests the other department |
| `studentId` | Integer | No | — | Filter by student ID |
| `actionType` | String | No | — | Filter by `action_type` |
| `search` | String | No | — | Search student name, scholar/enroll/admission number, reason, actionType, or request ID |
| `fromDate` | String (`YYYY-MM-DD`) | No | — | `effectiveDate >= fromDate` |
| `toDate` | String (`YYYY-MM-DD`) | No | — | `effectiveDate <= toDate` |

### Success Response (`200 OK` — Librarian Example)

```json
{
  "success": true,
  "message": "Student deactivation requests fetched successfully",
  "data": {
    "viewerRole": "LIBRARIAN",
    "visibleDepartments": ["LIBRARY"],
    "counts": {
      "PENDING": 1,
      "IN_PROGRESS": 0,
      "BLOCKED": 0,
      "APPROVED": 0,
      "REJECTED": 0
    },
    "requests": [
      {
        "id": 1,
        "studentId": 42,
        "actionType": "WITHDRAW",
        "fromStatus": "active",
        "toStatus": "Left Student",
        "overallStatus": "PENDING",
        "myApproval": {
          "id": 1,
          "department": "LIBRARY",
          "status": "PENDING",
          "pendingCount": 1,
          "dueAmount": 0
        },
        "approvals": [
          {
            "id": 1,
            "department": "LIBRARY",
            "status": "PENDING",
            "pendingCount": 1,
            "dueAmount": 0
          }
        ]
      }
    ]
  },
  "paginationData": {
    "total": 1,
    "page": 1,
    "limit": 20,
    "totalPages": 1
  }
}
```

---

## 3. Update Department Approval Status

* **API Name:** Update Department Approval Status
* **HTTP Method:** `PATCH`
* **Endpoint:** `/student-deactive-requests/:id/approval`
* **Authentication:** Cookie `accessToken` Required (`STATUS_CHANGE_REQUESTS_APPROVAL`, `STUDENT_LIST_EDIT`, `ADD_STUDENT`, `BOOK_ISSUE`, `RETURN_BOOK`, `LIBRARY_CREATION`, `CATALOGUE`, `FEES_INVOICE`, `STUDENT_FEE_PAYMENTS`, `FEES_PLAN`, or `FEES_TYPE`)
* **Description:** Updates a department row in `student_deactive_request_approvals`.
  * **`LIBRARIAN`**: Acts only on `LIBRARY` (`403` if passing `department: "FINANCE"`).
  * **`ACCOUNTANT`**: Acts only on `FINANCE` (`403` if passing `department: "LIBRARY"`).
  * **`ADMIN` / `CLIENT_ADMIN`**: Must specify `department` (`LIBRARY` or `FINANCE`).
  * **Fee & Finance Is Last Clearance Rule:** `ACCOUNTANT` (or `ADMIN` acting on `FINANCE`) can mark `FINANCE` as `IN_PROGRESS`, `BLOCKED`, or `REJECTED` at any time, but **cannot** mark `FINANCE` as `APPROVED` (`400`) until `LIBRARY.status === "APPROVED"` and any `LIBRARY` penalty decision is no longer `PENDING` (`operationalCleared === true`).
  * **Library Penalty Proposal:** `LIBRARIAN` (or `ADMIN` acting on `LIBRARY`) can propose recovery/fines via `settlementDataJson.penalties` (`[{ category, reason, amount }]`) or `dueAmount > 0`. This sets `penaltyApprovalStatus = "PENDING"`, keeping `operationalCleared = false` until Admin decides via `/penalty-decision`.
  * **Option B (No Auto-Deactivation):** Even when both `LIBRARY` and `FINANCE` become `APPROVED`, parent `overallStatus` remains `PENDING` (`studentStatusApplied: false`, `appliedAt: null`) and `students.student_status` stays `active` until `ADMIN` executes `PATCH /student-deactive-requests/:id/final-decision`.
  * **Rejection Rule:** If either department marks `REJECTED`, parent `overall_status` immediately becomes `REJECTED` and `students.student_status` remains `active`.

### Path Parameters

| Name | Type | Required | Description |
|---|---|---|---|
| `id` | Integer | Yes | `student_deactive_requests.id` |

### Request Body

```json
{
  "status": "APPROVED",
  "remarks": "All books returned and cleared",
  "pendingCount": 0,
  "dueAmount": 0,
  "refundableAmount": 0,
  "referenceNo": "LIB-CLR-001",
  "settlementDataJson": {
    "clearedBooks": 1
  }
}
```

### Library Penalty Proposal Example (`LIBRARIAN`)

```json
{
  "status": "APPROVED",
  "remarks": "1 damaged book; fine proposed for Admin review",
  "pendingCount": 1,
  "referenceNo": "LIB-PEN-001",
  "settlementDataJson": {
    "penalties": [
      {
        "category": "Damaged Book",
        "reason": "Water damage on cover",
        "amount": 1500
      }
    ]
  }
}
```

### Field Documentation

| Field | Type | Required | Nullable | Default | Description |
|---|---|---|---|---|---|
| `status` | Enum | Yes | No | — | `IN_PROGRESS`, `BLOCKED`, `APPROVED`, `REJECTED` |
| `department` | Enum | Conditional | No | Role-derived | `LIBRARY` or `FINANCE`. Required when caller is `ADMIN`; forbidden to mismatch for `LIBRARIAN`/`ACCOUNTANT` |
| `remarks` | String | Conditional | Yes | `null` | **Required when `status` is `REJECTED`** |
| `pendingCount` | Integer (`>= 0`) | No | No | Existing | Updated pending books or unpaid invoice count |
| `dueAmount` | Number (`>= 0`) | No | No | Existing | Updated fine or fee due amount |
| `refundableAmount` | Number (`>= 0`) | No | No | Existing | Updated refundable deposit amount |
| `referenceNo` | String (max 150) | No | Yes | `null` | Clearance or settlement reference number |
| `settlementDataJson` | Object / JSON string | No | Yes | `null` | Department settlement/clearance payload (`penalties` array supported on `LIBRARY`) |

### Success Response (`200 OK` — Finance Approved, Ready For Admin Final Decision)

```json
{
  "success": true,
  "message": "Approval status updated to APPROVED successfully",
  "data": {
    "id": 1,
    "studentId": 42,
    "toStatus": "Left Student",
    "overallStatus": "PENDING",
    "appliedAt": null,
    "studentStatusApplied": false,
    "operationalReadiness": {
      "libraryStatus": "APPROVED",
      "penaltyApprovalStatus": "NONE",
      "approvedPenaltyTotal": 0,
      "operationalCleared": true
    },
    "myApproval": {
      "id": 2,
      "studentDeactiveRequestId": 1,
      "department": "FINANCE",
      "status": "APPROVED",
      "pendingCount": 0,
      "dueAmount": 0,
      "refundableAmount": 12000,
      "referenceNo": "FIN-REC-2026-42"
    },
    "approvals": [
      {
        "id": 2,
        "studentDeactiveRequestId": 1,
        "department": "FINANCE",
        "status": "APPROVED",
        "pendingCount": 0,
        "dueAmount": 0,
        "refundableAmount": 12000,
        "referenceNo": "FIN-REC-2026-42"
      }
    ]
  }
}
```

---

## 4. Review Student Deactivation Request (4-Tab Role-Scoped Review)

* **API Name:** Review Student Deactivation Request
* **HTTP Method:** `GET`
* **Endpoints:**
  * `/student-deactive-requests/:id`
  * `/student-deactive-requests/single?id=:id`
* **Authentication:** Cookie `accessToken` Required (`STATUS_CHANGE_REQUESTS`, `STATUS_CHANGE_REQUESTS_SIDEBAR`, `STATUS_CHANGE_REQUESTS_VIEW`, `STATUS_CHANGE_REQUESTS_CREATE`, `STATUS_CHANGE_REQUESTS_APPROVAL`, `STATUS_CHANGE_REQUESTS_PENALTY_DECISION`, `STATUS_CHANGE_REQUESTS_FINAL_DECISION`, `STUDENT_LIST_EDIT`, `ADD_STUDENT`, `BOOK_ISSUE`, `RETURN_BOOK`, `LIBRARY_CREATION`, `CATALOGUE`, `FEES_INVOICE`, `STUDENT_FEE_PAYMENTS`, `FEES_PLAN`, `FEES_TYPE`, or `STUDENT_LIST`)
* **Description:** Returns the 4-tab Review payload (`requestDetails`, `departmentalClearance`, `financialReview`, `activityHistory`) strictly scoped to the caller's role, including **`liveCheck`** (re-queried from live DB tables `library_book_inventory`, `student_fee_invoice`, and `billing_schedule_items` while preserving the submit-time snapshot inside `cycleSnapshotJson`):
  * **`ADMIN` / `CLIENT_ADMIN`**: Full 4 tabs (both `LIBRARY` & `FINANCE`, `liveCheck.library` + `liveCheck.finance`, `financialReview.liveFinanceSnapshot`, penalty approval controls `canDecide`, `canFinalApprove`, `readyForFinalApproval`, `hasPendingPenalty`, `operationalReadiness`, and all audit logs).
  * **`LIBRARIAN`**: `requestDetails` + `LIBRARY` row + `liveCheck.library` only (`allBooksReturned`, `activeBooksCount`, `overdueBooksCount`, `books`) + request/Library `activityHistory` (`financialReview: null`, `FINANCE` details, `liveCheck.finance`, and `operationalReadiness` omitted).
  * **`ACCOUNTANT`**: `requestDetails` + `FINANCE` row + `liveCheck.finance` (`allDuesCleared`, `pendingDueAmount`, `unpaidInvoicesCount`, `invoices`, `futureSchedules`) + `operationalReadiness` (`libraryStatus`, `penaltyApprovalStatus`, `approvedPenaltyTotal`, `operationalCleared` — without exposing Library book lists) + `financialReview` (including `liveFinanceSnapshot`, `canDecide: false`) + `activityHistory`.

### Parameters

| Location | Name | Type | Required | Description |
|---|---|---|---|---|
| Path (`/:id`) or Query (`/single?id=`) | `id` | Integer | Yes | `student_deactive_requests.id` |

### Success Response (`200 OK` — Admin Example)

```json
{
  "success": true,
  "message": "Student deactivation request review fetched successfully",
  "data": {
    "viewerRole": "ADMIN",
    "visibleDepartments": ["LIBRARY", "FINANCE"],
    "requestDetails": {
      "id": 1,
      "studentId": 42,
      "actionType": "WITHDRAW",
      "fromStatus": "active",
      "toStatus": "Left Student",
      "reason": "Personal reasons",
      "overallStatus": "PENDING",
      "readyForFinalApproval": false,
      "hasPendingPenalty": true,
      "studentStatusApplied": false,
      "canFinalApprove": false
    },
    "departmentalClearance": {
      "operationalReadiness": {
        "libraryStatus": "APPROVED",
        "penaltyApprovalStatus": "PENDING",
        "approvedPenaltyTotal": 0,
        "operationalCleared": false
      },
      "liveCheck": {
        "checkedAt": "2026-12-10T10:15:00.000Z",
        "library": {
          "activeBooksCount": 0,
          "overdueBooksCount": 0,
          "allBooksReturned": true,
          "books": []
        },
        "finance": {
          "postedTotal": 100000,
          "paidTotal": 100000,
          "pendingDueAmount": 0,
          "unpaidInvoicesCount": 0,
          "refundableDepositTotal": 20000,
          "refundableDepositPaid": 20000,
          "futureUnpostedCount": 0,
          "futureUnpostedTotal": 0,
          "allDuesCleared": true,
          "invoices": [],
          "futureSchedules": []
        }
      },
      "approvals": [
        { "id": 1, "department": "LIBRARY", "status": "APPROVED", "dueAmount": 1500 },
        { "id": 2, "department": "FINANCE", "status": "PENDING", "dueAmount": 40000, "refundableAmount": 12000 }
      ]
    },
    "financialReview": {
      "departmentPenalties": [
        {
          "department": "LIBRARY",
          "approvalStatus": "PENDING",
          "totalProposedPenalty": 1500,
          "approvedPenaltyTotal": 0,
          "canDecide": true,
          "penalties": [
            {
              "category": "Damaged Book",
              "reason": "Water damage on cover",
              "amount": 1500,
              "status": "PENDING"
            }
          ]
        }
      ],
      "approvedRecoveriesTotal": 0,
      "financeSnapshot": { "pendingDueAmount": 40000, "refundableDepositPaid": 12000 },
      "liveFinanceSnapshot": { "pendingDueAmount": 0, "unpaidInvoicesCount": 0, "allDuesCleared": true },
      "financeSettlement": { "id": 2, "status": "PENDING", "dueAmount": 40000, "refundableAmount": 12000 }
    },
    "activityHistory": [
      {
        "eventLogId": null,
        "eventType": "STUDENT_DEACTIVE_REQUEST_CREATE",
        "action": "CREATE",
        "entity": "student_deactive_requests",
        "entityId": "1",
        "timestamp": "2026-12-10T09:00:00.000Z"
      }
    ]
  }
}
```

---

## 5. Decide Department Penalty (Admin Only)

* **API Name:** Decide Department Penalty
* **HTTP Method:** `PATCH`
* **Endpoint:** `/student-deactive-requests/:id/penalty-decision`
* **Authentication:** Cookie `accessToken` Required (`ADMIN` / `CLIENT_ADMIN` only with `STATUS_CHANGE_REQUESTS_PENALTY_DECISION`, `STUDENT_LIST_EDIT`, or `ADD_STUDENT`; returns `403` for `LIBRARIAN` / `ACCOUNTANT`)
* **Description:** Approves or rejects/waives a department's proposed penalty inside `settlement_data_json` when `overallStatus === "PENDING"`, `FINANCE.status !== "APPROVED"`, and target department's `penaltyApprovalStatus === "PENDING"`.
  * **`APPROVED`**: Sets `penaltyApprovalStatus = "APPROVED"`, locks `approvedPenaltyTotal = totalProposedPenalty` and `dueAmount = approvedPenaltyTotal`.
  * **`REJECTED`**: Waives the penalty (`penaltyApprovalStatus = "REJECTED"`, `approvedPenaltyTotal = 0`, `dueAmount = 0`).
  * Returns the updated `ADMIN` 4-tab Review payload.

### Path & Body Parameters

| Field | Type | Required | Default | Description |
|---|---|---|---|---|
| `id` (Path) | Integer | Yes | — | `student_deactive_requests.id` |
| `department` | Enum | No | `"LIBRARY"` | `LIBRARY` or `FINANCE` |
| `decision` | Enum | Yes | — | `APPROVED` or `REJECTED` |
| `remarks` | String | No | `null` | Admin remarks explaining approval or waiver |

### Request Body

```json
{
  "department": "LIBRARY",
  "decision": "APPROVED",
  "remarks": "Approved damaged-book recovery for Finance deduction"
}
```

### Success Response (`200 OK`)

Returns `{ success: true, message: "Department penalty APPROVED successfully", data: <Admin 4-Tab Review Payload> }`.

---

## 6. Finalize Deactivation Request (Admin Final Decision — Option B)

* **API Name:** Finalize Deactivation Request
* **HTTP Method:** `PATCH`
* **Endpoint:** `/student-deactive-requests/:id/final-decision`
* **Authentication:** Cookie `accessToken` Required (`ADMIN` / `CLIENT_ADMIN` only with `STATUS_CHANGE_REQUESTS_FINAL_DECISION`, `STUDENT_LIST_EDIT`, or `ADD_STUDENT`; returns `403` for `LIBRARIAN` / `ACCOUNTANT`)
* **Description:** Executes the final Admin decision on `student_deactive_requests`.
  * **`APPROVED`**: Validates that `overallStatus === "PENDING"`, `LIBRARY.status === "APPROVED"`, no `LIBRARY` penalty decision is `PENDING`, `FINANCE.status === "APPROVED"`, and the student is currently `active`. Updates `overallStatus = "APPROVED"`, sets `completedAt` & `appliedAt`, stores `additionalDetails.finalDecision`, and updates `students.student_status = toStatus`, `cancel_date = effectiveDate`, `cancel_reason = reason`, and `general_remark = remarks`.
  * **`REJECTED`**: Requires `remarks`. Sets `overallStatus = "REJECTED"`, sets `completedAt`, stores `additionalDetails.finalDecision`, and keeps `students.student_status = "active"`.

### Path & Body Parameters

| Field | Type | Required | Default | Description |
|---|---|---|---|---|
| `id` (Path) | Integer | Yes | — | `student_deactive_requests.id` |
| `decision` | Enum | Yes | — | `APPROVED` or `REJECTED` |
| `remarks` | String | Conditional | `null` | **Required when `decision` is `REJECTED`** |

### Request Body

```json
{
  "decision": "APPROVED",
  "remarks": "All departmental clearances verified; withdraw student"
}
```

### Success Response (`200 OK`)

```json
{
  "success": true,
  "message": "Student deactivation request APPROVED successfully",
  "data": {
    "id": 1,
    "studentId": 42,
    "toStatus": "Left Student",
    "overallStatus": "APPROVED",
    "completedAt": "2026-12-10T09:50:00.000Z",
    "appliedAt": "2026-12-10T09:50:00.000Z",
    "readyForFinalApproval": false,
    "hasPendingPenalty": false,
    "studentStatusApplied": true,
    "additionalDetails": {
      "finalDecision": {
        "decision": "APPROVED",
        "decidedBy": 10,
        "decidedAt": "2026-12-10T09:50:00.000Z",
        "remarks": "All departmental clearances verified; withdraw student"
      }
    }
  }
}
```

---

### Error Codes

| Status | Reason |
|---|---|
| `400` | Validation error / student already inactive / invalid `toStatus` / missing `remarks` on `REJECTED` / FINANCE cannot approve before LIBRARY & pending penalty clearance / no pending penalty found / request already finalized |
| `401` | Unauthorized (missing or invalid `accessToken`) |
| `403` | Forbidden (insufficient permissions, cross-department access attempt, or non-ADMIN calling penalty-decision / final-decision) |
| `404` | Student, deactivation request, or department approval record not found |
| `409` | Open deactivation request already exists for the student |
| `500` | Internal Server Error |
