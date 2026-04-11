# Aurum Design ERP — API & Business Logic Plan

## Payload CMS Mechanisms Used

| Mechanism | When to Use | Location |
|---|---|---|
| **Local API** | All server-side data ops inside hooks/endpoints | `payload.find()`, `payload.create()`, `payload.update()` |
| **Collection Hooks** | Auto-compute fields, trigger side-effects on save | `beforeChange`, `afterChange` per collection |
| **Custom Endpoints** | Complex multi-step operations not fitting CRUD | `endpoints[]` in collection or `payload.config.ts` |
| **Access Control** | RBAC — who can read/create/update/delete what | `access` property on each collection + field level |
| **Jobs Queue** | Scheduled / background tasks (overdue reminders) | `payload.jobs.queue()` + task definitions |
| **Globals** | Single-row config (`companySettings`) | `payload.findGlobal('company-settings')` |

> **Rule:** Never call REST API from server-side. Always use Local API inside hooks and endpoints.

---

## Module 1 — Attendance & Payroll

### Collection Hooks

#### `attendanceLogs` Hooks

```
beforeChange:
  - Auto-compute shiftEntries[].netMinutes = (punchOut - punchIn) - sum(breaks[].breakMinutes)
  - Auto-compute totalMinutes = sum(shiftEntries[].netMinutes)
  - Auto-compute overtimeMinutes = max(0, totalMinutes - (workingHoursPerDay * 60))
  - Validate geofencing: if companySettings.geofencingMode === 'enforce'
      → check punchInLocation within employee.allowedLocations radius
      → throw error if outside all locations
```

#### `attendanceCorrectionRequests` Hooks

```
afterChange (status → 'approved'):
  1. Fetch linked attendanceLogs record
  2. Update shiftEntries[shiftEntryIndex].punchIn / punchOut with requested values
  3. Recompute netMinutes, totalMinutes via Local API update
  4. Create notification → employee: "Your attendance correction for [date] was approved"

afterChange (status → 'rejected'):
  1. Create notification → employee: "Your attendance correction for [date] was rejected: [rejectionReason]"
```

#### `leaveRequests` Hooks

```
beforeChange:
  - Compute totalDays: count working days between startDate and endDate
    (exclude weekends from employee's shift, exclude holidays collection dates)
  - Validate: check leaveBalance.remaining >= totalDays, else throw error
  - Validate: endDate >= startDate

  [G15] beforeChange (status → 'cancelled'):
  - If previous status was 'pending' → allow freely
  - If previous status was 'approved':
    a. If startDate > today → allow
    b. If startDate <= today → block with error (unless user has 'leaveRequests:update' permission)

afterChange (status → 'approved'):
  1. Deduct from leaveBalances: used += totalDays, remaining -= totalDays
  2. Create attendanceLogs entries for each date in range, status = 'on-leave'
  3. Create notification → employee: "Leave approved for [startDate] to [endDate]"

afterChange (status → 'rejected'):
  1. Create notification → employee: "Leave request rejected: [rejectionReason]"

afterChange (status → 'cancelled'):
  1. If was previously approved → restore leaveBalance days
  2. [G15] Only update attendanceLogs where status = 'on-leave' AND shiftEntries is empty
     (never touch logs with real punch data)
  3. Set those empty logs back to status = 'absent'
```

#### `loanTransactions` Hooks

```
afterChange (type === 'credit' — repayment):
  1. loans.totalRepaid += transaction.amount
  2. loans.remainingBalance = loans.amount - loans.totalRepaid
  3. If remainingBalance <= 0: set loans.status = 'closed'

afterChange (type === 'debit' — new disbursement):
  1. Update loans.remainingBalance = loans.amount (reset on new debit)
```

#### `payrollRecords` Hooks

```
beforeChange (status → 'approved'):
  - Validate all earnings/deductions are computed
  - Auto-calc: loanDeduction = sum(active loans emiAmount for this employee)

afterChange (status → 'paid'):
  1. Create notification → employee: "Your salary for [period] has been credited"
  2. Create loanTransaction (credit) for any loanDeduction amount
     to update loan.totalRepaid automatically
```

#### `employees` Hooks

```
beforeChange (create):
  - Auto-generate employeeCode: query max existing code → increment
    e.g. last = 'ADF-007' → new = 'ADF-008'
  - Create Payload user (users collection) with email+temp password if user not provided
```

---

### Custom Endpoints — Attendance

#### `POST /api/attendance/punch-in`
**Purpose:** Employee punches in for a shift from mobile.

```
Body: { latitude?, longitude?, deviceTime? }
Auth: Required (employee session)
Permission: 'attendanceLogs:createOwn'

Logic:
  1. Get logged-in user → find employee record
  2. Get today's date
  3. Check if attendanceLogs exists for (employee, today)
     - If NO → create new log with shiftEntries[0].punchIn = now
     - If YES → push new entry to shiftEntries[] (multiple shifts)
  4. [G11] If deviceTime provided → store as punchInDeviceTime
  5. [G12] Geofencing check:
     - Fetch companySettings.geofencingMode
     - If 'off' → skip, set isWithinGeofence = null
     - If 'track-only':
       - Compare GPS with employee.allowedLocations radii
       - Set isWithinGeofence = true/false
       - If false → create notification to admin
       - Punch is still recorded (no block)
     - If 'enforce':
       - Compare GPS with employee.allowedLocations radii
       - Return 403 if outside all allowed locations
       - Set isWithinGeofence = true
  6. Store punchInLocation (lat, lng, reverse-geocoded address)
  7. Set log.status = 'present'

Returns: { attendanceLogId, shiftEntryIndex, punchInTime, isWithinGeofence }
```

#### `POST /api/attendance/punch-out`
**Purpose:** Employee punches out.

```
Body: { attendanceLogId, shiftEntryIndex, latitude?, longitude? }
Auth: Required

Logic:
  1. Find attendanceLogs record
  2. Validate shiftEntries[shiftEntryIndex].punchOut is null (not already out)
  3. Set punchOut = now
  4. Trigger beforeChange hook → recomputes netMinutes, totalMinutes
  5. If any active breaks → auto-close them first

Returns: { totalMinutes, netMinutes }
```

#### `POST /api/attendance/break-start`
**Purpose:** Employee starts a break.

```
Body: { attendanceLogId, shiftEntryIndex }
Auth: Required

Logic:
  1. Validate punchIn exists, punchOut is null (still in shift)
  2. Validate no unclosed break (breakEnd is null) already exists
  3. Push to shiftEntries[index].breaks[]: { breakStart: now }

Returns: { breakIndex, breakStart }
```

#### `POST /api/attendance/break-end`
**Purpose:** Employee ends a break.

```
Body: { attendanceLogId, shiftEntryIndex, breakIndex }
Auth: Required

Logic:
  1. Set breaks[breakIndex].breakEnd = now
  2. Compute breaks[breakIndex].breakMinutes = breakEnd - breakStart (minutes)
  3. Trigger recompute of netMinutes

Returns: { breakMinutes }
```

#### `GET /api/attendance/my-today`
**Purpose:** Employee gets their own current day's attendance status.

```
Auth: Required (employee)
Logic:
  1. Query attendanceLogs for (employee, today)
  2. Return current punch state, active breaks, totalMinutes so far
```

#### `GET /api/attendance/dashboard`
**Purpose:** Admin dashboard — daily summary across all employees.

```
Query params: ?date=2025-04-06&locationId=xxx&departmentId=xxx
Auth: Admin only

Logic:
  1. Query all attendanceLogs for date
  2. Group by status: present, absent, late, on-leave, etc.
  3. Join with employees for name, department, designation
  4. Return summary counts + employee list

Returns: { present: 12, absent: 3, onLeave: 2, late: 5, employees: [...] }
```

---

### Custom Endpoints — Payroll

#### `POST /api/payroll/generate`
**Purpose:** Admin triggers payroll generation for a period.

```
Body: { payrollPeriodId, employeeIds? } (empty = all active employees)
Auth: Admin only
Permission: 'payrollRecords:generate'

Logic:
  1. Fetch payrollPeriod (startDate, endDate)
  2. Fetch companySettings (pfEnabled, pfPercents, defaultSalaryComponents, overtimeRateMultiplier)
  3. For each active employee:
     a. Count attendanceLogs in period → workingDays, presentDays, leaveDays, absentDays
     b. Sum overtimeMinutes from attendanceLogs → overtimeHours
     c. Get employee salaryComponents (merge company defaults + per-employee overrides)
     d. Compute earnings:
        - Basic = salary.base * (presentDays + leaveDays) / workingDays
        - HRA, TA etc = fixed or % of Basic
        - Bonus = fixed amount if applicable
        - [G17] Overtime = (salary.base / workingDays / workingHoursPerDay) × overtimeHours × overtimeRateMultiplier
          If overtimePay > 0 → add to earnings[] as { component: 'Overtime', amount }
     e. Compute deductions:
        - PF Employee = 12% of Basic (if > pfApplicableAbove threshold)
        - PF Employer = 12% of Basic (goes in payslip as info)
        - TDS = configured amount or %
        - loanDeduction = sum active EMI loans
     f. Compute grossPay, totalDeductions, netPay
     g. Create payrollRecord (status: 'draft')
  4. Update payrollPeriod.status = 'processing'

Returns: { generated: 28, payrollPeriodId }
```

#### `POST /api/payroll/initialize-leave-balances`
**Purpose:** Run once at start of each year to create leaveBalance records.

```
Body: { year: 2025 }
Auth: Admin only

Logic:
  1. Fetch all active employees
  2. Fetch all leaveTypes
  3. For each employee × leaveType:
     - Check if leaveBalance already exists for year (skip if yes)
     - Create leaveBalance: totalAllotted = leaveType.annualAllowance
     - If leaveType.carryForward: find previous year balance, add carriedForward
```

---

## Module 2 — Project & Task Management

### Collection Hooks

#### `tasks` Hooks

```
beforeChange (create):
  - Auto-set createdBy = current user ID from req.user

beforeChange:
  - If status → 'completed': set completedAt = now, progressPercent = 100
  - If status → 'completed' AND taskLocation.required:
      Validate completionProof.latitude is provided, else warn

afterChange (create — new task):
  1. For each employee in assignedTo:
     - Create notification: "New task assigned: [title] — due [dueDate]"

afterChange (assignedTo changed):
  1. Find newly added employees (diff old vs new)
  2. Create notification for each new assignee

afterChange (status → 'completed'):
  1. Notify task.createdBy: "Task [title] marked complete by [user]"
  2. If isRecurring and (recurringEndDate is null OR recurringEndDate > today):
     - Calculate nextDueDate based on recurringPattern
     - Create new task (clone of current, status: 'todo', dueDate: nextDueDate)
     - Set new task.sourceTask = current task ID
     - Set current task.lastGeneratedAt = now

afterChange (status → 'blocked'):
  1. Notify all assignedTo: "Task [title] is now BLOCKED"
```

#### `timeEntries` Hooks

```
afterChange (create or update):
  1. Sum all timeEntries for task → newLoggedHours
  2. Update tasks.loggedHours = newLoggedHours via Local API
```

### Custom Endpoints — Projects & Tasks

#### `POST /api/tasks/:id/complete`
**Purpose:** Employee marks task complete with optional geotagging proof.

```
Body: { latitude?, longitude?, photos?: [mediaIds] }
Auth: Required (must be assignee or admin)

Logic:
  1. Validate user is in task.assignedTo or is admin
  2. If task.taskLocation.required:
     - Validate GPS within taskLocation radius
     - Return 403 if outside
  3. Update task:
     - status = 'completed'
     - completionProof = { latitude, longitude, timestamp: now, photos }
     - completedAt = now, progressPercent = 100
  4. Hooks fire: notifications, recurring generation
```

#### `GET /api/tasks/my-tasks`
**Purpose:** Employee dashboard — their own tasks.

```
Query: ?status=in-progress&priority=high&projectId=xxx
Auth: Required

Logic:
  1. Query tasks where assignedTo contains logged-in employee
  2. Apply filters
  3. Join with project name, client name
  4. Return grouped by status or priority
```

#### `GET /api/projects/:id/overview`
**Purpose:** Project manager's project health dashboard.

```
Auth: Admin or project manager

Returns:
  - Task counts by status
  - Overall progressPercent (avg of all tasks)
  - Overdue task count
  - Team members + workload (task count per person)
  - Milestones upcoming/missed
  - Budget: estimated vs actual (from expenses)
  - Billed vs received (from invoices/payments)
```

---

### Jobs Queue — Scheduled Tasks

#### Job: `checkOverdueTasks` (Daily Cron)

```
Schedule: Every day at 9:00 AM IST

Logic Part 1 — Overdue Tasks:
  1. Query all tasks where:
     - dueDate < today
     - status NOT IN ['completed', 'cancelled']
     - AND (reminderSentAt IS NULL OR reminderSentAt < 24 hours ago)
  2. For each overdue task:
     - For each employee in assignedTo:
         Create notification: "OVERDUE: [title] was due on [dueDate]"
     - Update task.reminderSentAt = now

Logic Part 2 — Missed Milestones [Gap 6 Fix]:
  1. Query all milestones where:
     - dueDate < today
     - status = 'upcoming'
  2. For each missed milestone:
     - Update milestone.status = 'missed'
     - Fetch project → get project.projectManager
     - Create notification → projectManager:
         "Milestone '[name]' in project '[projectName]' is now overdue/missed"

Payload config:
  tasks: [{
    slug: 'check-overdue-tasks',
    handler: async ({ payload }) => { ... }
  }]

Triggered by: Vercel Cron (free tier: 1 job/day) calling
  POST /api/payload-jobs/run?task=check-overdue-tasks
```

---

## Module 3 — Billing & Accounting

### Collection Hooks

#### `invoiceItems` Hooks

```
beforeChange:
  - Compute amount = quantity × unitPrice

afterChange (create or update):
  1. Sum all invoiceItems for invoice → newSubtotal
  2. Fetch invoice.taxPercent
  3. Update invoice:
     - subtotal = newSubtotal
     - taxAmount = newSubtotal × (taxPercent / 100)
     - totalAmount = subtotal + taxAmount
     - Recalculate balanceDue = totalAmount - paidAmount
```

#### `payments` Hooks

```
afterChange (create):
  1. Update invoice.paidAmount += payment.amount
  2. Recalculate invoice.balanceDue = totalAmount - paidAmount
  3. Auto-update invoice.status:
     - balanceDue <= 0 → 'paid'
     - paidAmount > 0 AND balanceDue > 0 → 'partially-paid'
  4. Create notification → admin: "Payment of ₹[amount] received for invoice [invoiceNumber]"
```

#### `expenses` Hooks [Gap 5 Fix]

```
beforeChange (create):
  - Auto-set paidBy = req.user.id (logged-in user)

aftChange (create or update):
  - If expense.project is set:
    1. Sum all expenses.amount where project = expense.project
    2. Update projects.budget.actual = total sum via Local API
  - This keeps project actual budget live without manual entry

aftChange (delete — soft-delete via status field):
  - Same: re-sum and update projects.budget.actual
```

### Custom Endpoints — Billing

#### `POST /api/invoices/:id/mark-sent`
**Purpose:** Admin marks invoice as sent to client.

```
Logic:
  1. Update invoice.status = 'sent'
  2. Create notification → admin: "Invoice [invoiceNumber] marked as sent"
```

#### `GET /api/accounting/pl-summary`
**Purpose:** P&L summary for dashboard.

```
Query: ?fromDate=2025-01-01&toDate=2025-03-31&projectId?=xxx
Auth: Admin only

Logic:
  1. totalIncome = sum(payments.amount in period)
  2. totalExpenses = sum(expenses.amount in period)
  3. totalPayroll = sum(payrollRecords.netPay for periods in range)
  4. netProfit = totalIncome - totalExpenses - totalPayroll

Returns:
  { totalIncome, totalExpenses, totalPayroll, netProfit,
    incomeByProject: [...], expenseByCategory: [...] }
```

---

## Employee Self-Service Endpoints [Gaps 1–4 Fix]

> These are the core APIs the mobile employee interface depends on.
> Without these, employees cannot see their own profile, history, leaves, or shift.

#### `GET /api/employees/me` [Gap 1 Fix]
**Purpose:** Employee fetches their own full profile on app load.

```
Auth: Required (any logged-in user)

Logic:
  1. Get req.user.id from session
  2. Query employees where user = req.user.id (depth: 2 to populate relationships)
  3. Return: employeeCode, firstName, lastName, avatar, designation,
             department, allowedLocations[], currentShift (active assignment),
             employmentType, status, salary.base, salary.paymentMode

Returns: Full employee profile object
Error: 404 if no employee record linked to this user (new user not yet onboarded)
```

#### `GET /api/attendance/my-history` [Gap 2 Fix]
**Purpose:** Employee browses their own historical attendance records.

```
Query params: ?month=3&year=2025  OR  ?fromDate=YYYY-MM-DD&toDate=YYYY-MM-DD
Auth: Required (employee — own data only)

Logic:
  1. Get employee ID from req.user → employees lookup
  2. Build date range filter from query params
     - Default: current month if no params provided
  3. Query attendanceLogs for (employee, date range)
  4. Populate: shiftEntries[], leaveType name (if on-leave)
  5. Return sorted by date descending

Returns:
  [
    { date, status, totalMinutes, overtimeMinutes,
      shiftEntries: [{ punchIn, punchOut, netMinutes, breaks[] }] }
  ]
Also returns: summary { presentDays, absentDays, leaveDays, lateDays, totalOvertimeHrs }
```

#### `GET /api/leaves/my-balance` [Gap 3 Fix]
**Purpose:** Employee checks remaining leave quota per leave type.

```
Query: ?year=2025 (defaults to current year)
Auth: Required (employee)

Logic:
  1. Get employee ID
  2. Query leaveBalances for (employee, year)
  3. Populate leaveType (name, code, color, isPaid)
  4. Return each type with allotted, used, remaining, carriedForward

Returns:
  [
    { leaveType: { name, code, color }, totalAllotted, used, remaining, carriedForward }
  ]
```

#### `GET /api/leaves/my-requests` [Gap 3 Fix]
**Purpose:** Employee views their own leave request history.

```
Query: ?status=pending&year=2025
Auth: Required (employee)

Logic:
  1. Get employee ID
  2. Query leaveRequests where employee = me
  3. Apply status filter if provided
  4. Apply year filter on startDate
  5. Populate leaveType name
  6. Sort by createdAt descending

Returns:
  [{ id, leaveType, startDate, endDate, totalDays, status, reason, rejectionReason }]
```

#### `GET /api/shifts/my-shift` [Gap 4 Fix]
**Purpose:** Employee views their currently active shift assignment.

```
Auth: Required (employee)

Logic:
  1. Get employee ID
  2. Query employeeShiftAssignments where:
     - employee = me
     - AND (effectiveTo IS NULL OR effectiveTo >= today)
     - AND effectiveFrom <= today
  3. Populate shift (name, startTime, endTime, workingDays,
     weeklyOffDays, graceMinutes, breakMinutes, isOvernight, isFullDay)
  4. Return all active shifts (employee may have multiple for split-shift pattern)

Returns:
  [{ shift: { name, startTime, endTime, workingDays, weeklyOffDays, graceMinutes }, effectiveFrom }]
```

---

## Cross-Cutting — Access Control (Dynamic RBAC)

> **All access control is handled by the existing dynamic RBAC system.** See the "RBAC Integration Strategy" section in `implementation_plan.md` for full details.
>
> No hardcoded `isAdmin()` checks — all access is permission-based via `setAccessControl(req.user, '{slug}:{action}')`.

**How it works:**
- `modifyCollection()` auto-applies `access.{action}` to every collection, calling `setAccessControl(req.user, '{slug}:{action}')`
- `setAccessControl()` checks the user's roles → permissions:
  1. Has `{slug}:read`? → return `true` (full access)
  2. Has `{slug}:readOwn`? → return query constraint `{ employee: { equals: employeeId } }` (own data only)
  3. Has `{slug}:approve`? → allowed for `update` action, field-level access restricts editable fields
  4. None? → return `false`

**Collection access patterns (all via RBAC permissions):**

| Pattern | Collections | Permissions needed |
|---|---|---|
| Admin full CRUD | departments, designations, locations, shifts, employeeShiftAssignments, leaveTypes, payrollPeriods, expenseCategories | `{slug}:read`, `{slug}:create`, `{slug}:update` |
| Admin full + Employee own | attendanceLogs, leaveRequests, leaveBalances, payrollRecords, loans, loanTransactions, attendanceCorrectionRequests | Admin: `{slug}:read` / Employee: `{slug}:readOwn` |
| Task access (assigned) | tasks | Admin: `tasks:read` / Employee: `tasks:readOwn` (uses `assignedTo contains`) |
| Approve pattern | leaveRequests, attendanceCorrectionRequests, payrollRecords | `{slug}:approve` — allows status change only, field-level access locks other fields |
| Everyone reads | holidays | `holidays:read` assigned to all roles |
| Custom endpoints | payroll generate, reports, etc. | Checked via `setAccessControl()` directly in handler |

---

## Auto-Code Generation Hooks Summary

| Collection | Field | Hook | Logic |
|---|---|---|---|
| `employees` | `employeeCode` | `beforeChange` (create) | Query MAX code → parse number → increment → pad to 3 digits |
| `projects` | `code` | `beforeChange` (create) | Query MAX `PRJ-XXX` → increment |
| `invoices` | `invoiceNumber` | `beforeChange` (create) | Read `companySettings.invoicePrefix` → query MAX → increment |
| `tasks` | `createdBy` | — | **[G19]** Handled by `modifyCollection()` — do NOT add to tasks definition |
| `taskComments` | `author` | `beforeChange` (create) | Set from `req.user.id` |

---

## API Endpoint Summary

| Method | Endpoint | Auth / Permission | Purpose |
|---|---|---|---|
| **Employee Self-Service** | | | |
| GET | `/api/employees/me` | Employee | Own full profile on app load |
| GET | `/api/employees/:id/live-status` | Admin or self | **[G13]** Real-time punch state |
| GET | `/api/attendance/my-today` | Employee | Own today punch status |
| GET | `/api/attendance/my-history` | Employee | Own attendance history by month/range |
| GET | `/api/leaves/my-balance` | Employee | Leave quota remaining per type |
| GET | `/api/leaves/my-requests` | Employee | Own leave request history |
| GET | `/api/shifts/my-shift` | Employee | Currently active shift assignment |
| GET | `/api/tasks/my-tasks` | Employee | Own task list with filters |
| **Attendance** | | | |
| POST | `/api/attendance/punch-in` | `attendanceLogs:createOwn` | Punch in (geofence check) |
| POST | `/api/attendance/punch-out` | `attendanceLogs:updateOwn` | Punch out + compute minutes |
| POST | `/api/attendance/break-start` | `attendanceLogs:updateOwn` | Start break |
| POST | `/api/attendance/break-end` | `attendanceLogs:updateOwn` | End break + compute duration |
| GET | `/api/attendance/dashboard` | `attendanceLogs:read` | Daily overview all employees |
| GET | `/api/attendance/dashboard-by-location` | `attendanceLogs:read` | **[G14]** Multi-location breakdown |
| **Payroll** | | | |
| POST | `/api/payroll/generate` | `payrollRecords:generate` | Bulk payroll generation |
| POST | `/api/payroll/initialize-leave-balances` | `leaveBalances:create` | Year-start leave setup |
| **Projects & Tasks** | | | |
| POST | `/api/tasks/:id/complete` | `tasks:updateOwn` | Complete + geotagging proof |
| GET | `/api/projects/:id/overview` | `projects:read` | Project health dashboard |
| **Billing & Accounting** | | | |
| POST | `/api/invoices/:id/mark-sent` | `invoices:update` | Mark invoice as sent |
| GET | `/api/accounting/pl-summary` | `reports:plSummary` | P&L summary report |
| **Reports [G16]** | | | |
| GET | `/api/reports/attendance-summary` | `reports:attendanceSummary` | Dept/designation attendance report |
| GET | `/api/reports/payroll-summary` | `reports:payrollSummary` | Dept/designation payroll report |
| GET | `/api/reports/organization-overview` | `reports:organizationOverview` | Org-wide KPIs |
| **System** | | | |
| POST | `/api/payload-jobs/run` | Internal (cron) | Trigger scheduled jobs |

> All standard CRUD (`GET /api/employees`, `POST /api/leaves`, etc.) are **auto-generated by Payload** — no custom code needed for those.

---

## Frontend ↔ API Usage Pattern

```
Mobile Employee Flow:
  App Load    → GET /api/employees/me              (profile, shift, allowedLocations)
  Live Status → GET /api/employees/:id/live-status [G13] (real-time punch state)
  Home Screen → GET /api/attendance/my-today       (current punch state)
  Punch In    → POST /api/attendance/punch-in      (geofence validated, deviceTime sent)
  Break Start → POST /api/attendance/break-start
  Break End   → POST /api/attendance/break-end
  Punch Out   → POST /api/attendance/punch-out
  History Tab → GET /api/attendance/my-history     (?month=3&year=2025)
  My Shift    → GET /api/shifts/my-shift           (timing, working days, grace)
  Leave Tab   → GET /api/leaves/my-balance         (leave quota)
              → GET /api/leaves/my-requests        (request history)
  Cancel Leave→ PATCH /api/leave-requests/:id      [G15] { status: 'cancelled' } (validated)
  Apply Leave → POST /api/leave-requests           (standard Payload REST)
  Correction  → POST /api/attendance-correction-requests  (standard Payload REST)
  My Tasks    → GET /api/tasks/my-tasks            (?status=in-progress)
  Complete    → POST /api/tasks/:id/complete       (with GPS + photos)
  Holidays    → GET /api/holidays                  [G21] (?where[year][equals]=2025)

Admin Flow (Payload Admin Panel + custom dashboards):
  Attendance  → GET /api/attendance/dashboard               (?date=today&departmentId=xxx)
  By Location → GET /api/attendance/dashboard-by-location   [G14] (?date=today)
  Emp. Status → GET /api/employees/:id/live-status          [G13]
  Payroll     → POST /api/payroll/generate
  Approve Leave   → PATCH /api/leave-requests/:id            { status: 'approved' }
  Approve Correction → PATCH /api/attendance-correction-requests/:id { status: 'approved' }
  Invoices    → POST /api/invoices + POST /api/invoice-items (standard REST)
  Mark Sent   → POST /api/invoices/:id/mark-sent
  Payments    → POST /api/payments                 (standard REST, hook auto-updates invoice)
  P&L         → GET /api/accounting/pl-summary     (?fromDate=...&toDate=...)
  Project View → GET /api/projects/:id/overview
  Year Init   → POST /api/payroll/initialize-leave-balances  { year: 2025 }
  Reports     → GET /api/reports/attendance-summary          [G16] (?groupBy=department)
              → GET /api/reports/payroll-summary             [G16] (?groupBy=department)
              → GET /api/reports/organization-overview       [G16]
```
