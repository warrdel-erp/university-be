# Student Deactive Requests APIs

Postman collection: `docs/postman/student-deactive-requests.postman_collection.json`

Provides endpoints for submitting student deactivation requests and fetching role-filtered department approval queues (`LIBRARIAN` -> `LIBRARY`, `ACCOUNTANT` -> `FINANCE`, `ADMIN`/`CLIENT_ADMIN` -> all requests).

| | |
|---|---|
| **Auth** | Cookie `accessToken={{token}}` Required (`userAuth` + `checkAccessAny`) |
| **Base URL** | `{{baseurl}}` (default `http://localhost:8080`) |
| **Mount Path** | `/student-deactive-requests` |

### Headers (all endpoints)

| Header | Required | Description |
|---|---|---|
| Cookie | Yes | `accessToken={{token}}` |
| Content-Type | Yes (for `POST`) | `application/json` or `multipart/form-data` |
| Accept | Yes | `application/json` |

---

## 1. Submit Student Deactivation Request

* **API Name:** Submit Student Deactivation Request
* **HTTP Method:** `POST`
* **Endpoint:** `/student-deactive-requests`
* **Authentication:** Cookie `accessToken` Required (`STUDENT_LIST_EDIT` or `ADD_STUDENT`)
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

* **`toStatus`**: `Cancel Student`, `Left Student`, `Long Absent`, `Non Attendant`, `deactive`, `transferred`, `graduated`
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
* **Authentication:** Cookie `accessToken` Required (`STUDENT_LIST_EDIT`, `BOOK_ISSUE`, `RETURN_BOOK`, `LIBRARY_CREATION`, `CATALOGUE`, `FEES_INVOICE`, `STUDENT_FEE_PAYMENTS`, `FEES_PLAN`, `FEES_TYPE`, or `STUDENT_LIST`)
* **Description:** Fetches deactivation requests tailored to the caller's active role:
  * **`LIBRARIAN` (`SYS_LIBRARIAN`)**: Sees only `LIBRARY` approval items (`visibleDepartments: ["LIBRARY"]`, `myApproval` populated, `FINANCE` details hidden).
  * **`ACCOUNTANT` (`SYS_ACCOUNTANT`)**: Sees only `FINANCE` approval items (`visibleDepartments: ["FINANCE"]`, `myApproval` populated, `LIBRARY` details hidden).
  * **`ADMIN` / `CLIENT_ADMIN` (`SYS_CLIENT_ADMIN` / `UNIVERSITY` scope)**: Sees all requests with both `LIBRARY` and `FINANCE` approvals.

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
* **Authentication:** Cookie `accessToken` Required (`STUDENT_LIST_EDIT`, `ADD_STUDENT`, `BOOK_ISSUE`, `RETURN_BOOK`, `LIBRARY_CREATION`, `CATALOGUE`, `FEES_INVOICE`, `STUDENT_FEE_PAYMENTS`, `FEES_PLAN`, or `FEES_TYPE`)
* **Description:** Updates a department row in `student_deactive_request_approvals`.
  * **`LIBRARIAN`**: Acts only on `LIBRARY` (`403` if passing `department: "FINANCE"`).
  * **`ACCOUNTANT`**: Acts only on `FINANCE` (`403` if passing `department: "LIBRARY"`).
  * **`ADMIN` / `CLIENT_ADMIN`**: Must specify `department` (`LIBRARY` or `FINANCE`).
  * **Auto-Deactivation Rule:** When **both** `LIBRARY` and `FINANCE` become `APPROVED`, `student_deactive_requests.overall_status` updates to `APPROVED` (`completed_at`, `applied_at` set) and `students.student_status`, `cancel_date`, `cancel_reason` update automatically.
  * **Rejection Rule:** If either department marks `REJECTED`, parent `overall_status` becomes `REJECTED` and `students.student_status` remains `active`.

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
| `settlementDataJson` | Object / JSON string | No | Yes | `null` | Department-specific settlement or clearance payload |

### Success Response (`200 OK`)

```json
{
  "success": true,
  "message": "Approval status updated to APPROVED successfully",
  "data": {
    "id": 1,
    "studentId": 42,
    "toStatus": "Left Student",
    "overallStatus": "APPROVED",
    "appliedAt": "2026-12-10T09:40:00.000Z",
    "studentStatusApplied": true,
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

### Error Codes

| Status | Reason |
|---|---|
| `400` | Validation error / student already inactive / invalid `toStatus` / missing `remarks` on `REJECTED` / already finalized |
| `401` | Unauthorized (missing or invalid `accessToken`) |
| `403` | Forbidden (insufficient permissions or cross-department access attempt) |
| `404` | Student or deactivation request not found |
| `409` | Open deactivation request already exists for the student |
| `500` | Internal Server Error |
