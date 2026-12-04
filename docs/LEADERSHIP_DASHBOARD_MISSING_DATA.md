# Institutional Leadership Dashboard — Implemented APIs & Missing Data List

## 1. Implemented APIs (`modules/leadership-dashboard/`)

Mounted at `/dashboard/leadership` in `app.js`:

1. `GET /dashboard/leadership/overview` — Top 6 KPI cards (`totalStudents`, `totalEmployees` + student-faculty ratio, `studentAttendance`, `academicDelivery`, `examinationPerformance`, `feeCollectionEfficiency` with `syllabusCoverage` fallback), role/permission capabilities (`canViewFinance`, `canViewOperations`), and filter dropdowns (`campuses`, `academicYears`, `terms`).
2. `GET /dashboard/leadership/today` — Daily Student Attendance (`present`, `absent`, `otherLeaves`, `pending`, `recordingCoveragePct`), Employee Attendance (`present`, `onLeave`, `absent`, `scheduledEmployees`), Academic Sessions (`scheduled`, `completed`, `inProgress`, `upcoming`, `missed`), and Today's Schedule (`exam_schedule`, `jobs`, `holiday`).
3. `GET /dashboard/leadership/academics` — Attendance, Session Delivery, and Syllabus Coverage summary strip, cumulative monthly trend (`metric=attendance|delivery|syllabus`), and Programme/Department breakdown (`groupBy=programme|department`) with `attendanceRiskCount` from `academic_regulation.minimum_attendance`.
4. `GET /dashboard/leadership/students` — Active students, YoY growth, New Enrolments, Graduated, Withdrawals, multi-year Strength Trend (`years=3|5`), Admission Intake (`batch.intake_capacity`), and Programme Breakdown (`groupBy=strength|intake`).
5. `GET /dashboard/leadership/examination` — Active Backlogs, Result Publication Coverage, Historical Exam Cycles (`cycles=3|5`), Programme Pass % & Change, and PO/CO defined counts.
6. `GET /dashboard/leadership/finance` — Permission-gated Fee Collection & Receivables (`dueDemand`, `collected`, `overdue`, `beyond90Days`, `collectionPct`, monthly/cumulative FY graph). Returns `403` when the user lacks finance permissions or holds a `Dean` role.
7. `GET /dashboard/leadership/milestones` — Upcoming milestones (`days=7|15|30`) across Examination Sessions/Schedules, Holidays, Campus Jobs, and Billing Schedules / Fee Invoice Due Dates (finance items excluded automatically when `!canViewFinance`).
8. `GET /dashboard/leadership/attention` — Requiring Attention counters (`criticalExceptions`, `overdueObligations`, `pendingDecisions`) and top priority groups across Infrastructure service tickets (with `LOW`/`MEDIUM`/`HIGH`/`CRITICAL` stage counts), Examination session stages & overdue result publications, Finance pending billing schedules & ungenerated invoices (`canViewFinance` gated), Academics courses/teachers behind planned `lecture_window` schedules, and Administration pending leave approvals.

---

## 2. Not Created / Missing DB Data List

### A. APIs Not Created (Major DB Tables Missing)

1. **`GET /dashboard/leadership/operations` (Institutional Operations Card)**
   - **Approved Staffing Positions & Vacancies:** `department_positions` defines positions, but has no sanctioned/approved headcount quota column (`sanctionedCount`), so filled vs. vacant positions cannot be computed.
   - **Hostel Occupancy & Mess:** `dormitory_list` (`intake`) and `add_dormitory` (`number_of_bed`) exist, but there is no student-to-bed/room allocation model and no Mess model.
   - **Fleet Availability %:** `transport_vehicle` has no operational/maintenance/breakdown status column.
   - **Resource / Classroom Utilisation %:** No room booking/utilisation tracking model beyond static classroom capacity and timetable slots.
   - **Function-wise Open & Critical Issues:** Only `amc_service_ticket` tracks open/critical tickets for Assets; Library, Hostel, Transport, and Resource functions have no issue/ticket tables.

2. **Other Requiring Attention Categories (Not in Current DB):**
   - **Budget Approval Requests:** No budget/expense approval model exists (`GET /attention` maps the Finance card to pending `billing_schedule_items` and `non_generated` invoices).
   - **Academic Policy & General Administrative Approvals:** `approval_requests` currently only handles `approvalFor: "leave"` (`GET /attention` maps Administration to pending leave approvals).
   - **Compliance Submission Overdue:** No accreditation/regulatory compliance tracking model exists.
   - **Unresolved Critical Grievances:** No student/staff grievance model exists.

---

### B. Sub-Metrics Flagged Unavailable Inside Created APIs (`available: false`)

1. **Income & Expenditure (Accrual) — inside `GET /finance`**
   - Missing: General Ledger, Institutional Expenditure, Payroll/Salary Expense, Vendor Expense, and Budget tables (`student_fee_payment` only tracks fee/billing payments, not full institutional operating expenses).
   - Missing: Configurable institutional fee collection target % (e.g., `90%`) and shortfall calculation.

2. **OBE Attainment & PSO — inside `GET /examination`**
   - Missing: `PSO` (Program Specific Outcomes) model.
   - Missing: Approved OBE attainment target & achieved summary tables (`po` and `co` definitions exist, so `definedCount` is returned while `attainmentAvailable: false`).

3. **Date-wise Substitute Arrangements — inside `GET /today`**
   - Missing: `teacher_substitute` only stores static `(user_id, substitute_user_id)` pairs, with no date-wise substitute assignment/pending request status.

4. **Syllabus & Delivery Target Curves — inside `GET /academics`**
   - Missing: Month-by-month expected syllabus pacing plan table and configurable programme-level attendance/delivery target thresholds (attendance risk uses `academic_regulation.minimum_attendance` where configured).

5. **Calendar Milestone Categories — inside `GET /milestones`**
   - Missing: Dedicated **Academic Council Meetings** and **Accreditation / Compliance Deadlines** event tables/categories.
