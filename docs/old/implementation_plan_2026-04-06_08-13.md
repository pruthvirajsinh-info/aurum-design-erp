# Aurum Design ERP — Collections Schema Plan

## Overview

Interior/Architecture firm ERP built on **Payload CMS + Neon PostgreSQL + Vercel**.  
Covering **2 modules**: Attendance & Payroll, and Project & Task Management.  
RBAC already exists (`users`, `roles`, `permissions`). All new collections plug into that system.

---

## Existing Collections (Keep / Extend)

| Collection | Slug | Notes |
|---|---|---|
| Users | `users` | Extend with employee profile fields |
| Roles | `roles` | Keep as-is |
| Permissions | `permissions` | Keep as-is |
| Media | `media` | Already exists, reuse for attachments |

---

## Module 1 — Attendance & Payroll

### 1. `employees` — Employee Profiles

> Extends the `users` auth collection with HR-related profile data. Consider this a "profile" linked 1:1 to a user.

| Field | Type | Required | Notes |
|---|---|---|---|
| `user` | Relationship → `users` | ✅ | 1:1 link, unique |
| `employeeCode` | Text | ✅ | Auto-generated e.g. `ADF-001`, unique |
| `firstName` | Text | ✅ | |
| `lastName` | Text | ✅ | |
| `phone` | Text | ❌ | Regex validation for Indian phone |
| `avatar` | Upload → `media` | ❌ | Profile photo |
| `gender` | Select (`male`, `female`, `other`) | ❌ | |
| `dateOfBirth` | Date | ❌ | |
| `designation` | Text | ✅ | e.g. "Senior Designer" |
| `department` | Relationship → `departments` | ✅ | |
| `joiningDate` | Date | ✅ | |
| `employmentType` | Select (`full-time`, `part-time`, `contractor`, `intern`) | ✅ | |
| `status` | Select (`active`, `inactive`, `on-leave`, `terminated`) | ✅ | Default: `active` |
| `reportingTo` | Relationship → `employees` | ❌ | Self-referential manager |
| `salary` (group) | | | |
| `salary.base` | Number | ✅ | Monthly CTC in ₹ |
| `salary.paymentMode` | Select (`bank`, `cash`, `cheque`) | ✅ | |
| `bankDetails` (group) | | | |
| `bankDetails.accountNumber` | Text | ❌ | |
| `bankDetails.ifsc` | Text | ❌ | |
| `bankDetails.bankName` | Text | ❌ | |
| `address` (group) | | | |
| `address.line1` | Text | ❌ | |
| `address.city` | Text | ❌ | |
| `address.state` | Text | ❌ | |
| `address.pincode` | Text | ❌ | |
| `emergencyContact` (group) | | | |
| `emergencyContact.name` | Text | ❌ | |
| `emergencyContact.phone` | Text | ❌ | |
| `emergencyContact.relation` | Text | ❌ | |

---

### 2. `departments` — Organization Departments

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | e.g. "Design", "Accounts", "Site" |
| `code` | Text | ✅ | e.g. `DSG`, unique |
| `head` | Relationship → `employees` | ❌ | Department head |
| `description` | Textarea | ❌ | |

---

### 3. `shifts` — Shift Templates

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | e.g. "Morning Shift", "Night Shift" |
| `code` | Text | ✅ | e.g. `MS`, unique |
| `startTime` | Text | ✅ | "09:00" (HH:mm) |
| `endTime` | Text | ✅ | "18:00" (HH:mm) |
| `isOvernight` | Checkbox | ✅ | True if end < start (crosses midnight) |
| `graceMinutes` | Number | ✅ | Late arrival grace in minutes. Default: 15 |
| `breakMinutes` | Number | ✅ | Allowed break time. Default: 60 |
| `workingDays` | Select (multi) | ✅ | `mon`, `tue`, `wed`, `thu`, `fri`, `sat`, `sun` |
| `weeklyOffDays` | Select (multi) | ✅ | Weekly off days, e.g. `sat`, `sun` |
| `isAlternateWeekOff` | Checkbox | ❌ | For alternate Saturday offs |

---

### 4. `employeeShiftAssignments` — Assign Shifts to Employees

| Field | Type | Required | Notes |
|---|---|---|---|
| `employee` | Relationship → `employees` | ✅ | |
| `shift` | Relationship → `shifts` | ✅ | |
| `effectiveFrom` | Date | ✅ | |
| `effectiveTo` | Date | ❌ | Null = currently active |
| `notes` | Textarea | ❌ | |

---

### 5. `attendanceLogs` — Daily Punch Records

| Field | Type | Required | Notes |
|---|---|---|---|
| `employee` | Relationship → `employees` | ✅ | |
| `date` | Date | ✅ | |
| `punchIn` | Date (with time) | ✅ | |
| `punchOut` | Date (with time) | ❌ | Missing = still in |
| `totalMinutes` | Number | ❌ | Computed on save via hook |
| `overtimeMinutes` | Number | ❌ | Computed via hook |
| `status` | Select | ✅ | `present`, `absent`, `half-day`, `late`, `on-leave`, `holiday`, `week-off` |
| `isManualEntry` | Checkbox | ✅ | True when admin edits/creates |
| `approvedBy` | Relationship → `users` | ❌ | If manually adjusted |
| `location` (group) | | | |
| `location.latitude` | Number | ❌ | GPS punch-in location |
| `location.longitude` | Number | ❌ | |
| `location.address` | Text | ❌ | Reverse geocoded |
| `breaks` (array) | | | |
| `breaks[].breakStart` | Date | ✅ | |
| `breaks[].breakEnd` | Date | ❌ | |
| `breaks[].breakMinutes` | Number | ❌ | Computed |
| `notes` | Textarea | ❌ | Admin notes |

> **Unique constraint**: `(employee, date)` — one record per employee per day.

---

### 6. `leaveTypes` — Leave Type Configuration

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | e.g. "Casual Leave", "Sick Leave" |
| `code` | Text | ✅ | `CL`, `SL`, `PL`, unique |
| `isPaid` | Checkbox | ✅ | |
| `annualAllowance` | Number | ✅ | Days per year. 0 = unlimited |
| `carryForward` | Checkbox | ✅ | Can unused leaves carry to next year? |
| `maxCarryForward` | Number | ❌ | Max days that can carry forward |
| `applicableGenders` | Select (multi) | ❌ | e.g. Maternity Leave → `female` only |
| `color` | Text | ❌ | Hex color for calendar display |

---

### 7. `leaveRequests` — Employee Leave Applications

| Field | Type | Required | Notes |
|---|---|---|---|
| `employee` | Relationship → `employees` | ✅ | |
| `leaveType` | Relationship → `leaveTypes` | ✅ | |
| `startDate` | Date | ✅ | |
| `endDate` | Date | ✅ | >= startDate |
| `totalDays` | Number | ✅ | Computed via hook |
| `isHalfDay` | Checkbox | ❌ | |
| `halfDaySession` | Select (`morning`, `afternoon`) | ❌ | Visible when isHalfDay: true |
| `reason` | Textarea | ✅ | |
| `status` | Select | ✅ | `pending`, `approved`, `rejected`, `cancelled` |
| `approvedBy` | Relationship → `users` | ❌ | |
| `approvedAt` | Date | ❌ | |
| `rejectionReason` | Textarea | ❌ | Filled when status = rejected |
| `attachments` | Upload → `media` | ❌ | e.g. doctor cert for sick leave |

---

### 8. `leaveBalances` — Employee Leave Balance Tracking

| Field | Type | Required | Notes |
|---|---|---|---|
| `employee` | Relationship → `employees` | ✅ | |
| `leaveType` | Relationship → `leaveTypes` | ✅ | |
| `year` | Number | ✅ | e.g. 2025 |
| `totalAllotted` | Number | ✅ | |
| `used` | Number | ✅ | Auto-updated on leave approval |
| `remaining` | Number | ✅ | Computed: allotted - used |
| `carriedForward` | Number | ❌ | From previous year |

> **Unique constraint**: `(employee, leaveType, year)`

---

### 9. `payrollPeriods` — Pay Cycle Definitions

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | e.g. "March 2025 Payroll" |
| `month` | Number | ✅ | 1–12 |
| `year` | Number | ✅ | |
| `startDate` | Date | ✅ | |
| `endDate` | Date | ✅ | |
| `status` | Select | ✅ | `draft`, `processing`, `finalized`, `paid` |
| `processedBy` | Relationship → `users` | ❌ | |
| `finalizedAt` | Date | ❌ | |

---

### 10. `payrollRecords` — Per-Employee Salary Slips

| Field | Type | Required | Notes |
|---|---|---|---|
| `employee` | Relationship → `employees` | ✅ | |
| `payrollPeriod` | Relationship → `payrollPeriods` | ✅ | |
| `workingDays` | Number | ✅ | Total working days in period |
| `presentDays` | Number | ✅ | |
| `leaveDays` | Number | ✅ | Paid leaves |
| `absentDays` | Number | ✅ | |
| `overtimeHours` | Number | ❌ | |
| `earnings` (array) | | | |
| `earnings[].component` | Text | ✅ | e.g. "Basic", "HRA", "Bonus" |
| `earnings[].amount` | Number | ✅ | |
| `deductions` (array) | | | |
| `deductions[].component` | Text | ✅ | e.g. "PF", "TDS", "Loan EMI" |
| `deductions[].amount` | Number | ✅ | |
| `loanDeduction` | Number | ❌ | Auto-calculated from active loans |
| `grossPay` | Number | ✅ | Sum of earnings |
| `totalDeductions` | Number | ✅ | Sum of deductions |
| `netPay` | Number | ✅ | gross - deductions |
| `status` | Select | ✅ | `draft`, `approved`, `paid` |
| `paymentDate` | Date | ❌ | |
| `paymentReference` | Text | ❌ | Bank transfer ref / cheque no |
| `notes` | Textarea | ❌ | |

> **Unique constraint**: `(employee, payrollPeriod)`

---

### 11. `loans` — Employee Loans & Advances

| Field | Type | Required | Notes |
|---|---|---|---|
| `employee` | Relationship → `employees` | ✅ | |
| `type` | Select | ✅ | `loan`, `advance` |
| `amount` | Number | ✅ | Principal amount disbursed |
| `disbursedOn` | Date | ✅ | |
| `disbursedBy` | Relationship → `users` | ✅ | |
| `purpose` | Textarea | ❌ | |
| `repaymentType` | Select | ✅ | `lump-sum`, `emi` |
| `emiAmount` | Number | ❌ | Monthly deduction if EMI |
| `emiStartMonth` | Number | ❌ | Month (1–12) |
| `emiStartYear` | Number | ❌ | |
| `totalRepaid` | Number | ✅ | Auto-updated. Default: 0 |
| `remainingBalance` | Number | ✅ | Auto-updated: amount - totalRepaid |
| `status` | Select | ✅ | `active`, `closed`, `written-off` |

---

### 12. `loanTransactions` — Loan Payment Log

| Field | Type | Required | Notes |
|---|---|---|---|
| `loan` | Relationship → `loans` | ✅ | |
| `employee` | Relationship → `employees` | ✅ | Denormalized for quick queries |
| `payrollRecord` | Relationship → `payrollRecords` | ❌ | If deducted via payroll |
| `transactionDate` | Date | ✅ | |
| `amount` | Number | ✅ | |
| `type` | Select | ✅ | `debit` (new loan), `credit` (repayment) |
| `notes` | Text | ❌ | |

---

### 13. `holidays` — Official Holiday Calendar

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | e.g. "Diwali", "Republic Day" |
| `date` | Date | ✅ | |
| `type` | Select | ✅ | `national`, `regional`, `optional`, `company` |
| `isOptional` | Checkbox | ✅ | Optional holidays (employee can choose) |
| `year` | Number | ✅ | For filtering by year |

---

## Module 2 — Project & Task Management

### 14. `clients` — Client Master

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | e.g. "Rajan Shah" |
| `company` | Text | ❌ | If corporate client |
| `email` | Email | ❌ | |
| `phone` | Text | ❌ | |
| `address` (group) | | | |
| `address.line1` | Text | ❌ | |
| `address.city` | Text | ❌ | |
| `address.state` | Text | ❌ | |
| `contactPerson` | Text | ❌ | If company |
| `status` | Select | ✅ | `active`, `inactive`, `prospect` |
| `notes` | Textarea | ❌ | |

---

### 15. `projects` — Top-Level Projects

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | e.g. "Kapoor Bungalow - Living Room" |
| `code` | Text | ✅ | Auto-generated, unique. e.g. `PRJ-001` |
| `client` | Relationship → `clients` | ✅ | |
| `projectManager` | Relationship → `employees` | ✅ | |
| `team` | Relationship → `employees` (many) | ❌ | All assigned team members |
| `description` | Richtext | ❌ | |
| `projectType` | Select | ✅ | `residential`, `commercial`, `hospitality`, `office` |
| `phase` | Select | ✅ | `consultation`, `concept-design`, `design-development`, `procurement`, `execution`, `handover` |
| `status` | Select | ✅ | `not-started`, `active`, `on-hold`, `completed`, `cancelled` |
| `priority` | Select | ✅ | `low`, `medium`, `high`, `urgent` |
| `startDate` | Date | ✅ | |
| `expectedEndDate` | Date | ✅ | |
| `actualEndDate` | Date | ❌ | Filled on completion |
| `budget` (group) | | | |
| `budget.estimated` | Number | ❌ | ₹ |
| `budget.actual` | Number | ❌ | ₹ |
| `location` (group) | | | |
| `location.address` | Text | ❌ | Site address |
| `location.latitude` | Number | ❌ | For geofencing |
| `location.longitude` | Number | ❌ | |
| `location.radiusMeters` | Number | ❌ | Geofence radius. Default: 100m |
| `attachments` | Upload → `media` (many) | ❌ | Floor plans, moodboards |
| `notes` | Textarea | ❌ | Internal notes |

---

### 16. `tasks` — Project Tasks

| Field | Type | Required | Notes |
|---|---|---|---|
| `title` | Text | ✅ | |
| `project` | Relationship → `projects` | ✅ | |
| `parentTask` | Relationship → `tasks` | ❌ | Self-ref for sub-tasks |
| `description` | Richtext | ❌ | |
| `assignedTo` | Relationship → `employees` (many) | ✅ | Multiple assignees |
| `createdBy` | Relationship → `users` | ✅ | Auto-set via hook |
| `status` | Select | ✅ | `todo`, `in-progress`, `review`, `blocked`, `completed`, `cancelled` |
| `priority` | Select | ✅ | `low`, `medium`, `high`, `urgent` |
| `phase` | Select | ❌ | Inherits from project or overrides |
| `dueDate` | Date | ✅ | |
| `startDate` | Date | ❌ | |
| `completedAt` | Date | ❌ | Auto-set when status → completed |
| `estimatedHours` | Number | ❌ | |
| `loggedHours` | Number | ❌ | Summed from timeEntries |
| `isRecurring` | Checkbox | ❌ | |
| `recurringPattern` | Select | ❌ | `daily`, `weekly`, `monthly` — visible if isRecurring |
| `dependsOn` | Relationship → `tasks` (many) | ❌ | Dependent tasks (blocked by) |
| `location` (group) | | | For field/site tasks |
| `location.required` | Checkbox | ❌ | Must punch from location |
| `location.latitude` | Number | ❌ | |
| `location.longitude` | Number | ❌ | |
| `location.radiusMeters` | Number | ❌ | |
| `attachments` | Upload → `media` (many) | ❌ | |
| `tags` | Text (array) | ❌ | For filtering/grouping |

---

### 17. `taskComments` — Task Discussion Thread

| Field | Type | Required | Notes |
|---|---|---|---|
| `task` | Relationship → `tasks` | ✅ | |
| `author` | Relationship → `users` | ✅ | Auto-set |
| `content` | Richtext | ✅ | |
| `attachments` | Upload → `media` (many) | ❌ | |
| `createdAt` | Date | ✅ | Auto-set |

---

### 18. `timeEntries` — Task Time Logging

| Field | Type | Required | Notes |
|---|---|---|---|
| `task` | Relationship → `tasks` | ✅ | |
| `employee` | Relationship → `employees` | ✅ | |
| `date` | Date | ✅ | |
| `hoursLogged` | Number | ✅ | Max: 24 |
| `description` | Textarea | ❌ | What was done |
| `isBillable` | Checkbox | ✅ | Default: true |

---

### 19. `milestones` — Project Milestones

| Field | Type | Required | Notes |
|---|---|---|---|
| `project` | Relationship → `projects` | ✅ | |
| `name` | Text | ✅ | e.g. "Client Design Approval" |
| `dueDate` | Date | ✅ | |
| `status` | Select | ✅ | `upcoming`, `achieved`, `missed` |
| `description` | Textarea | ❌ | |
| `achievedAt` | Date | ❌ | When status → achieved |

---

### 20. `notifications` — In-App Notifications

| Field | Type | Required | Notes |
|---|---|---|---|
| `recipient` | Relationship → `users` | ✅ | |
| `type` | Select | ✅ | `task-assigned`, `task-overdue`, `leave-approved`, `leave-rejected`, `payroll-generated`, `task-commented`, etc. |
| `title` | Text | ✅ | Short notification title |
| `message` | Textarea | ✅ | |
| `relatedTo` | Relationship (polymorphic) | ❌ | Links to task / leave / payroll |
| `isRead` | Checkbox | ✅ | Default: false |
| `readAt` | Date | ❌ | |

---

## Globals (Singleton Config)

### `companySettings`
| Field | Type | Notes |
|---|---|---|
| `companyName` | Text | |
| `logo` | Upload → `media` | |
| `workingHoursPerDay` | Number | Default: 8 |
| `payrollCycleDay` | Number | Day of month payroll runs (e.g. 30) |
| `timezone` | Text | e.g. `Asia/Kolkata` |
| `currency` | Text | Default: `INR` |
| `pfEnabled` | Checkbox | Provident Fund |
| `pfEmployeePercent` | Number | Default: 12 |
| `pfEmployerPercent` | Number | Default: 12 |
| `esiEnabled` | Checkbox | |
| `whatsappEnabled` | Checkbox | For notifications |
| `whatsappApiKey` | Text | |

---

## Collection Summary Table

| # | Collection Slug | Module | Records/Nature |
|---|---|---|---|
| 1 | `employees` | Both | Employee HR profiles |
| 2 | `departments` | Payroll | Org structure |
| 3 | `shifts` | Payroll | Shift templates |
| 4 | `employeeShiftAssignments` | Payroll | Employee ↔ Shift mapping |
| 5 | `attendanceLogs` | Payroll | Daily punch records |
| 6 | `leaveTypes` | Payroll | Leave configuration |
| 7 | `leaveRequests` | Payroll | Leave applications |
| 8 | `leaveBalances` | Payroll | Per-employee leave balance/year |
| 9 | `payrollPeriods` | Payroll | Monthly payroll cycles |
| 10 | `payrollRecords` | Payroll | Salary slips |
| 11 | `loans` | Payroll | Loan/advance records |
| 12 | `loanTransactions` | Payroll | Debit/credit log |
| 13 | `holidays` | Payroll | Holiday calendar |
| 14 | `clients` | Projects | Client master |
| 15 | `projects` | Projects | Project master |
| 16 | `tasks` | Projects | Task tracking |
| 17 | `taskComments` | Projects | Task discussion |
| 18 | `timeEntries` | Projects | Billable time logs |
| 19 | `milestones` | Projects | Project milestones |
| 20 | `notifications` | Both | In-app notifications |
| G1 | `companySettings` (Global) | Both | App-wide config |

---

## Open Questions for You

> [!IMPORTANT]
> Please review the following decision points and answer — they affect how we build the collections.

**A. Employee Login — how should employees log in?**
- a) Use Payload `users` collection with `auth:true` (email + password)
- b) A separate login with phone OTP
- c) Email login only for admins, employees use a PIN/code on the attendance screen

**B. Payroll — salary component structure?**
- a) Simple: just basic salary, HRA, bonus as fixed amounts
- b) Formula-based: define component as % of basic (e.g. HRA = 40% of basic)
- c) Fully customizable per employee

**C. PF / Tax Deductions?**
- a) Yes, include Indian PF (12%) + TDS calculations
- b) Simple deductions only, no statutory compliance needed
- c) Skip for now, add later

**D. WhatsApp / SMS Notifications?**
- a) Yes, integrate WhatsApp Business API (e.g. Twilio, Wati)
- b) In-app only for now
- c) Email notifications only

**E. Billing / Accounting module mentioned in prompt — is that needed now?**
- a) Yes, add billing/invoicing module now
- b) No, skip for now — do modules 1 & 2 first
- c) Just client billing linked to projects (simple invoice collection)

**F. Geofencing for attendance punch-in?**
- a) Yes, employees must be within location radius to punch in
- b) Optional — track location but don't enforce it
- c) No location tracking needed

