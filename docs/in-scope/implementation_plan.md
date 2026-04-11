# Aurum Design ERP — Final Implementation Plan v2
> All gaps from gap analysis applied. All decisions locked.

---

## Stack & Architecture

| Layer | Technology |
|---|---|
| Backend / Admin Panel | Payload CMS 3 |
| Database | Neon PostgreSQL (free tier) |
| Deployment | Vercel |
| Auth | Payload built-in (email + password) |
| Notifications | In-app only (`notifications` collection). WhatsApp → Phase 2 config slot ready. |
| File Storage | Payload local uploads (Vercel Blob for production) |
| Scheduled Jobs | Payload Jobs Queue (built-in, for overdue task reminders) |
| Export/Reports | Frontend: `xlsx` library for Excel, data from local API |

---

## Decision Log (All Locked ✅)

| # | Decision | Answer |
|---|---|---|
| A | Employee Login | A1 — Email + Password (Payload auth) |
| B | Salary Components | Simple + dynamic per-employee overrides |
| C | PF / Tax | Indian PF 12%+12%, TDS configurable via companySettings |
| D | Notifications | In-app only. WhatsApp config slot kept for Phase 2 |
| E | Billing/Accounting | Yes — invoices (income) + expenses (spending) |
| F | Geofencing | track-only default; configurable via companySettings |
| G1 | Attendance Corrections | New `attendanceCorrectionRequests` collection |
| G2 | Designation | New `designations` master collection |
| G3 | Multiple shifts/day | G3b — `shiftEntries[]` array inside one `attendanceLogs` per day |
| G4 | Task Progress | `progressPercent` (0–100) field on `tasks` |
| G5 | Accounting expenses | New `expenses` collection |
| G6 | Auto task reminders | Payload Jobs Queue + `reminderSentAt` field on tasks |
| G7 | Geotagging proof | `completionProof` group on `tasks` |
| G8 | Recurring task automation | `recurringEndDate`, `lastGeneratedAt`, `sourceTask` on tasks |
| G9 | Expense categories | New `expenseCategories` collection |
| G10 | RBAC Integration | Extend existing dynamic permission system (see RBAC section below) |
| G11 | Offline Punch Sync | Backend supports `deviceTime` field; offline sync is frontend concern (Phase 2) |
| G12 | Geofence Track-Only Mode | `isWithinGeofence` flag on `shiftEntries[]` + admin notification |
| G13 | Employee Live Status | New endpoint `GET /api/employees/:id/live-status` |
| G14 | Multi-Location Dashboard | New endpoint `GET /api/attendance/dashboard-by-location` |
| G15 | Leave Cancellation Rules | Validation rules in `leaveRequests` `beforeChange` hook |
| G16 | Report Endpoints | 3 new report endpoints for department/designation/org-wise views |
| G17 | Overtime Pay | `overtimeRateMultiplier` in `companySettings` + payroll generation logic |
| G18 | Globals Config | Add `globals: [CompanySettings]` to `payload.config.ts` |
| G19 | `createdBy` Conflict | Tasks collection skips `createdBy` — already added by `modifyCollection()` |
| G20 | Soft-Delete Strategy | Collections with `status` use status-based archival; others allow hard delete via RBAC |
| G21 | Holidays API | `holidays:read` permission for all authenticated users |

---

## RBAC Integration Strategy (Gap C3 — Resolved ✅)

> The existing codebase has a **dynamic RBAC** system: `setOnInit.ts` auto-generates `{slug}:{action}` permissions for every collection, stores them in the `permissions` collection, assigns them to `roles`, and `setAccessControl.ts` checks them at runtime. The ERP extends this same system — no new architecture needed.

### How It Works Today

- `const.ts` → `baseCollectionList` (all collections) + `actions` array (`admin`, `create`, `delete`, `read`, `readVersions`, `unlock`, `update`)
- `setOnInit.ts` → generates permission records for every `{slug}:{action}` combo on server start
- `CollectionList.ts` → `modifyCollection()` applies `access.{action}` to every collection, calling `setAccessControl(req.user, '{slug}:{action}')`
- `setAccessControl.ts` → checks if user's roles contain the required permission → returns `true` or `false`

### What Changes for ERP

#### 1. `const.ts` — Add new collections + custom actions + ownership map

```typescript
// Standard Payload access keys (unchanged)
export const actions = [
  'admin', 'create', 'delete', 'read', 'readVersions', 'unlock', 'update',
] as const;

// NEW: Extended permissions (not Payload access keys — checked internally by setAccessControl)
export const customActions = [
  'readOwn',      // Employee sees only their own records
  'createOwn',    // Employee creates their own records (punch-in, leave request)
  'updateOwn',    // Employee updates their own records (task progress)
  'approve',      // Manager/Admin approves (leaves, corrections, payroll)
] as const;

// NEW: Maps collection slug → field that ties a record to logged-in user
export const ownershipField: Record<string, { field: string; through: 'employee' | 'user' }> = {
  // Filter by employee ID (need user → employee lookup first)
  'attendanceLogs':                { field: 'employee',   through: 'employee' },
  'leaveRequests':                 { field: 'employee',   through: 'employee' },
  'leaveBalances':                 { field: 'employee',   through: 'employee' },
  'payrollRecords':                { field: 'employee',   through: 'employee' },
  'loans':                         { field: 'employee',   through: 'employee' },
  'loanTransactions':              { field: 'employee',   through: 'employee' },
  'attendanceCorrectionRequests':  { field: 'employee',   through: 'employee' },
  'timeEntries':                   { field: 'employee',   through: 'employee' },
  'tasks':                         { field: 'assignedTo', through: 'employee' }, // hasMany → uses 'contains'
  // Filter by user ID directly (no lookup needed)
  'notifications':                 { field: 'recipient',  through: 'user' },
  'taskComments':                  { field: 'author',     through: 'user' },
  'employees':                     { field: 'user',       through: 'user' },
};

// baseCollectionList → add ALL 28+ new collections here
```

#### 2. `setOnInit.ts` — Generate permissions for both standard + custom actions

```
Loop 1 (existing): collections × actions      → "attendanceLogs:read", "leaveRequests:create", ...
Loop 2 (new):      collections × customActions → "attendanceLogs:readOwn", "leaveRequests:approve", ...
```

All permissions are stored in the `permissions` collection and can be assigned to roles via the admin UI.

#### 3. `setAccessControl.ts` — Return query constraints for "Own" permissions

```typescript
// Simplified logic for the "read" action:
function setAccessControl(user, requiredPermission) {
  // requiredPermission = "attendanceLogs:read"
  const [slug, action] = requiredPermission.split(':');

  // 1. FULL access? (admin/HR)
  if (userHasPermission(user, requiredPermission)) return true;

  // 2. OWN access? (employee) — return WHERE clause
  if (action === 'read' && userHasPermission(user, `${slug}:readOwn`)) {
    const ownership = ownershipField[slug];
    const id = ownership.through === 'user' ? user.id : getEmployeeId(user);
    // Single relation → equals, multi relation (tasks.assignedTo) → contains
    return { [ownership.field]: { equals: id } };
  }

  // 3. APPROVE fallback for "update" action
  if (action === 'update' && userHasPermission(user, `${slug}:approve`)) {
    return true; // allowed through — field-level access restricts which fields
  }

  return false;
}
```

#### 4. `modifyCollection()` — No change

It still maps only the 7 standard `actions` to Payload's `access` property. The `customActions` are checked **internally** by `setAccessControl` when Payload calls `access.read()` or `access.update()`.

#### 5. Approve permissions — Field-level access control

`approve` permission allows the `update` call through, but **field-level access** restricts what can be changed:

```typescript
// Example: leaveRequests collection
{
  name: 'status',
  type: 'select',
  access: {
    update: ({ req }) =>
      setAccessControl(req.user, 'leaveRequests:update') ||
      setAccessControl(req.user, 'leaveRequests:approve'),
  },
},
{
  name: 'startDate',
  type: 'date',
  access: {
    // Only full update permission — approver CANNOT change dates
    update: ({ req }) => setAccessControl(req.user, 'leaveRequests:update'),
  },
},
```

| Role | `leaveRequests:update` | `leaveRequests:approve` | Can change `status`? | Can change `startDate`? |
|---|---|---|---|---|
| Admin | ✅ | ✅ | ✅ | ✅ |
| Manager | ❌ | ✅ | ✅ | ❌ |
| Employee | ❌ | ❌ | ❌ | ❌ |

Same pattern applies to: `attendanceCorrectionRequests:approve`, `payrollRecords:approve`

#### 6. Custom endpoint permissions

Non-CRUD endpoints (payroll generate, attendance punch, reports) check permissions directly:

```typescript
// POST /api/payroll/generate
handler: async (req) => {
  if (!setAccessControl(req.user, 'payrollRecords:generate')) {
    throw new APIError('Unauthorized', 401);
  }
  // ... business logic
}
```

These permissions (`generate`, `punchIn`, etc.) are added to `customActions` and auto-seeded by `setOnInit`.

### Role Templates (Seeded via setOnInit or admin UI)

| Role | Standard Permissions | Custom Permissions |
|---|---|---|
| **Super Admin** | ALL `{slug}:{action}` | ALL `{slug}:{customAction}` |
| **HR Manager** | `employees:*`, `attendance*:*`, `leave*:*`, `payroll*:*`, `shifts:*`, `departments:*` | `leaveRequests:approve`, `attendanceCorrectionRequests:approve`, `payrollRecords:approve` |
| **Project Manager** | `projects:*`, `tasks:*`, `milestones:*`, `clients:*`, `timeEntries:read` | `tasks:readOwn`, `timeEntries:readOwn` |
| **Accountant** | `invoices:*`, `payments:*`, `expenses:*`, `expenseCategories:*` | — |
| **Employee** | — (no full CRUD on anything) | `attendanceLogs:readOwn`, `attendanceLogs:createOwn`, `leaveRequests:readOwn`, `leaveRequests:createOwn`, `payrollRecords:readOwn`, `tasks:readOwn`, `tasks:updateOwn`, `notifications:readOwn` |

### User → Employee Lookup

Most `readOwn` permissions filter by `employee` field, but `req.user` is a `users` record. `setAccessControl` resolves this:

- If `ownershipField[slug].through === 'user'` → use `req.user.id` directly
- If `ownershipField[slug].through === 'employee'` → query `employees` where `user = req.user.id` → use `employee.id`
- Cache the employee ID in `req.context.employeeId` to avoid repeated lookups within one request

### Query Operator Note

- **Single relationships** (`attendanceLogs.employee`) → use `{ equals: id }`
- **Multi relationships** (`tasks.assignedTo`) → use `{ contains: id }`
- The `ownershipField` config or the collection field definition itself determines which operator to use

---

## Existing Collections (Keep / Extend)

| Slug | Action |
|---|---|
| `users` | Keep. Auth collection (email + password). All humans log in here. |
| `roles` | Keep as-is. RBAC already built. |
| `permissions` | Keep as-is. RBAC already built. |
| `media` | Keep. Reused for all file uploads across all modules. |

---

## Module 1 — HR & Attendance

### 1. `employees` — Employee Profiles

> Stores HR data. 1:1 linked to a `users` auth record. Separate to keep auth clean.

| Field | Type | Required | Notes |
|---|---|---|---|
| `user` | Relationship → `users` | ✅ | 1:1, unique |
| `employeeCode` | Text | ✅ | Auto-gen `ADF-001`. Unique. |
| `firstName` | Text | ✅ | |
| `lastName` | Text | ✅ | |
| `phone` | Text | ❌ | Regex: Indian phone `^[6-9]\d{9}$` |
| `avatar` | Upload → `media` | ❌ | Profile photo |
| `gender` | Select | ❌ | `male` \| `female` \| `other` |
| `dateOfBirth` | Date | ❌ | |
| `designation` | Relationship → `designations` | ✅ | **[FIXED Gap 2]** Was free-text, now relationship |
| `department` | Relationship → `departments` | ✅ | |
| `joiningDate` | Date | ✅ | |
| `employmentType` | Select | ✅ | `full-time` \| `part-time` \| `contractor` \| `intern` |
| `status` | Select | ✅ | `active` \| `inactive` \| `on-leave` \| `terminated`. Default: `active` |
| `reportingTo` | Relationship → `employees` | ❌ | Self-referential manager |
| `allowedLocations` | Relationship → `locations` (many) | ❌ | Geofence punch-in locations |
| **salary group** | | | |
| `salary.base` | Number | ✅ | Monthly CTC ₹ |
| `salary.paymentMode` | Select | ✅ | `bank` \| `cash` \| `cheque` |
| **salaryComponents array** | | ❌ | Per-employee overrides of company defaults |
| `salaryComponents[].name` | Text | ✅ | e.g. "HRA" |
| `salaryComponents[].type` | Select | ✅ | `earning` \| `deduction` |
| `salaryComponents[].valueType` | Select | ✅ | `fixed` \| `percent-of-basic` |
| `salaryComponents[].value` | Number | ✅ | ₹ amount OR % number |
| `salaryComponents[].isActive` | Checkbox | ✅ | Toggle without deleting |
| **bankDetails group** | | | |
| `bankDetails.accountNumber` | Text | ❌ | |
| `bankDetails.ifsc` | Text | ❌ | Regex: `^[A-Z]{4}0[A-Z0-9]{6}$` |
| `bankDetails.bankName` | Text | ❌ | |
| **address group** | | | |
| `address.line1` | Text | ❌ | |
| `address.city` | Text | ❌ | |
| `address.state` | Text | ❌ | |
| `address.pincode` | Text | ❌ | Regex: `^\d{6}$` |
| **emergencyContact group** | | | |
| `emergencyContact.name` | Text | ❌ | |
| `emergencyContact.phone` | Text | ❌ | |
| `emergencyContact.relation` | Text | ❌ | |

---

### 2. `designations` — Designation Master 🆕 [Gap 2 Fix]

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | "Senior Designer", "Project Manager". Unique. |
| `code` | Text | ✅ | `SD`, `PM`. Unique. |
| `department` | Relationship → `departments` | ❌ | Suggested home department |
| `isActive` | Checkbox | ✅ | Default: true |

---

### 3. `departments` — Org Departments

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | "Design", "Site", "Accounts". Unique. |
| `code` | Text | ✅ | `DSG`, `SITE`. Unique. |
| `head` | Relationship → `employees` | ❌ | Department head |
| `description` | Textarea | ❌ | |

---

### 4. `locations` — Office / Site Locations

> Used for geofencing attendance punch-in and field task assignments.

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | "Head Office", "Kapoor Site" |
| `type` | Select | ✅ | `office` \| `site` \| `remote` |
| `address` | Text | ✅ | |
| `latitude` | Number | ❌ | Required if geofencingMode = `enforce` |
| `longitude` | Number | ❌ | |
| `radiusMeters` | Number | ❌ | Geofence radius. Default: 100 |
| `isActive` | Checkbox | ✅ | Default: true |

---

### 5. `shifts` — Shift Templates

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | "Morning Shift", "Night Shift", "24hr Shift" |
| `code` | Text | ✅ | `MS`, `NS`. Unique. |
| `startTime` | Text | ✅ | "09:00" (HH:mm) |
| `endTime` | Text | ✅ | "18:00" (HH:mm) |
| `isOvernight` | Checkbox | ✅ | Auto-detected if endTime < startTime |
| `isFullDay` | Checkbox | ❌ | 24-hour shifts |
| `graceMinutes` | Number | ✅ | Late arrival grace. Default: 15 |
| `breakMinutes` | Number | ✅ | Allowed total break time. Default: 60 |
| `workingDays` | Select (multi) | ✅ | `mon` `tue` `wed` `thu` `fri` `sat` `sun` |
| `weeklyOffDays` | Select (multi) | ✅ | Weekly off days |
| `isAlternateWeekOff` | Checkbox | ❌ | Alternate Saturday off pattern |

---

### 6. `employeeShiftAssignments` — Shift → Employee Mapping

| Field | Type | Required | Notes |
|---|---|---|---|
| `employee` | Relationship → `employees` | ✅ | |
| `shift` | Relationship → `shifts` | ✅ | |
| `effectiveFrom` | Date | ✅ | |
| `effectiveTo` | Date | ❌ | Null = currently active |
| `notes` | Textarea | ❌ | |

> Multiple active assignments for one employee = multiple shifts assigned (e.g. alternate pattern).

---

### 7. `attendanceLogs` — Daily Attendance Record 🔄 [Gap 3 Fix — G3b]

> One record per employee per day. Multiple shifts supported via `shiftEntries[]` array.

| Field | Type | Required | Notes |
|---|---|---|---|
| `employee` | Relationship → `employees` | ✅ | |
| `date` | Date | ✅ | |
| `status` | Select | ✅ | `present` \| `absent` \| `half-day` \| `on-leave` \| `holiday` \| `week-off` |
| `isManualEntry` | Checkbox | ✅ | True when admin creates/edits the record |
| `approvedBy` | Relationship → `users` | ❌ | Set when manually adjusted |
| `totalMinutes` | Number | ❌ | Sum of all shiftEntries.netMinutes. Auto-computed. |
| `overtimeMinutes` | Number | ❌ | Auto-computed across all shifts |
| **shiftEntries array** | | ❌ | **[Gap 3 Fix]** One entry per shift worked that day |
| `shiftEntries[].shift` | Relationship → `shifts` | ❌ | Which shift template |
| `shiftEntries[].punchIn` | Date (datetime) | ✅ | Server time |
| `shiftEntries[].punchInDeviceTime` | Date (datetime) | ❌ | **[G11]** Client device time (for offline sync) |
| `shiftEntries[].punchOut` | Date (datetime) | ❌ | Null = still clocked in |
| `shiftEntries[].isWithinGeofence` | Checkbox | ❌ | **[G12]** Auto-computed at punch-in. `false` if outside allowed locations |
| `shiftEntries[].punchInLocation.latitude` | Number | ❌ | GPS at punch-in |
| `shiftEntries[].punchInLocation.longitude` | Number | ❌ | |
| `shiftEntries[].punchInLocation.address` | Text | ❌ | Reverse geocoded |
| `shiftEntries[].breaks` | Array | ❌ | |
| `shiftEntries[].breaks[].breakStart` | Date (datetime) | ✅ | |
| `shiftEntries[].breaks[].breakEnd` | Date (datetime) | ❌ | |
| `shiftEntries[].breaks[].breakMinutes` | Number | ❌ | Auto-computed |
| `shiftEntries[].netMinutes` | Number | ❌ | Auto: (punchOut - punchIn) - totalBreakMinutes |
| `notes` | Textarea | ❌ | Admin notes |

> **Unique constraint:** `(employee, date)` — exactly one log per employee per day.  
> **Hook:** `beforeChange` auto-computes `totalMinutes`, `overtimeMinutes` by summing all `shiftEntries[].netMinutes`.  
> **Hook — Geofence [G12]:** `beforeChange` on punch-in: if `geofencingMode = 'track-only'` and employee is outside all `allowedLocations` radii → set `isWithinGeofence = false` + create notification to admin. If `geofencingMode = 'enforce'` → throw error 403.

---

### 8. `attendanceCorrectionRequests` — Employee Correction Workflow 🆕 [Gap 1 Fix]

> Employees submit punch-in corrections. Admin approves → log auto-updated.

| Field | Type | Required | Notes |
|---|---|---|---|
| `employee` | Relationship → `employees` | ✅ | Auto-set from logged-in user |
| `attendanceLog` | Relationship → `attendanceLogs` | ❌ | Link to existing log (null if day has no log yet) |
| `date` | Date | ✅ | The date needing correction |
| `shiftEntryIndex` | Number | ❌ | Which `shiftEntries[]` item to correct (0-based). Null = new entry. |
| `requestedPunchIn` | Date (datetime) | ❌ | What employee claims punch-in was |
| `requestedPunchOut` | Date (datetime) | ❌ | What employee claims punch-out was |
| `reason` | Textarea | ✅ | Why correction is needed |
| `status` | Select | ✅ | `pending` \| `approved` \| `rejected`. Default: `pending` |
| `reviewedBy` | Relationship → `users` | ❌ | Admin who reviewed |
| `reviewedAt` | Date | ❌ | |
| `rejectionReason` | Textarea | ❌ | |

> **Hook:** `afterChange` on status → `approved`: auto-updates the linked `attendanceLogs` record and recomputes `totalMinutes`.

---

### 9. `leaveTypes` — Leave Type Configuration

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | "Casual Leave", "Sick Leave", "Paid Leave" |
| `code` | Text | ✅ | `CL`, `SL`, `PL`. Unique. |
| `isPaid` | Checkbox | ✅ | |
| `annualAllowance` | Number | ✅ | Days/year. 0 = unlimited |
| `carryForward` | Checkbox | ✅ | Carry unused to next year? |
| `maxCarryForward` | Number | ❌ | Max days to carry. Null = no cap |
| `applicableGenders` | Select (multi) | ❌ | Blank = all. Use `female` for Maternity etc. |
| `color` | Text | ❌ | Hex color for calendar UI |

---

### 10. `leaveRequests` — Leave Applications

| Field | Type | Required | Notes |
|---|---|---|---|
| `employee` | Relationship → `employees` | ✅ | |
| `leaveType` | Relationship → `leaveTypes` | ✅ | |
| `startDate` | Date | ✅ | |
| `endDate` | Date | ✅ | Validation: >= startDate |
| `totalDays` | Number | ✅ | Auto-computed via hook (excludes weekends/holidays) |
| `isHalfDay` | Checkbox | ❌ | |
| `halfDaySession` | Select | ❌ | `morning` \| `afternoon`. Visible only if isHalfDay |
| `reason` | Textarea | ✅ | |
| `status` | Select | ✅ | `pending` \| `approved` \| `rejected` \| `cancelled`. Default: `pending` |
| `approvedBy` | Relationship → `users` | ❌ | |
| `approvedAt` | Date | ❌ | |
| `rejectionReason` | Textarea | ❌ | |
| `attachments` | Upload → `media` (many) | ❌ | e.g. medical cert for sick leave |

> **Hook:** `afterChange` on status → `approved`: deducts from `leaveBalances` and creates `attendanceLogs` entries with status `on-leave` for each day.

---

### 11. `leaveBalances` — Per-Employee Balance per Year

| Field | Type | Required | Notes |
|---|---|---|---|
| `employee` | Relationship → `employees` | ✅ | |
| `leaveType` | Relationship → `leaveTypes` | ✅ | |
| `year` | Number | ✅ | e.g. 2025 |
| `totalAllotted` | Number | ✅ | |
| `used` | Number | ✅ | Auto-updated on leave approval. Default: 0 |
| `remaining` | Number | ✅ | Computed: allotted - used |
| `carriedForward` | Number | ❌ | From previous year |

> **Unique constraint:** `(employee, leaveType, year)`

---

## Module 1 — Payroll

### 12. `payrollPeriods` — Pay Cycle Definitions

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | "March 2025 Payroll" |
| `month` | Number | ✅ | 1–12 |
| `year` | Number | ✅ | |
| `startDate` | Date | ✅ | |
| `endDate` | Date | ✅ | |
| `status` | Select | ✅ | `draft` \| `processing` \| `finalized` \| `paid` |
| `processedBy` | Relationship → `users` | ❌ | |
| `finalizedAt` | Date | ❌ | |

---

### 13. `payrollRecords` — Individual Salary Slips

| Field | Type | Required | Notes |
|---|---|---|---|
| `employee` | Relationship → `employees` | ✅ | |
| `payrollPeriod` | Relationship → `payrollPeriods` | ✅ | |
| `workingDays` | Number | ✅ | Total working days in period |
| `presentDays` | Number | ✅ | |
| `leaveDays` | Number | ✅ | Paid leaves taken |
| `absentDays` | Number | ✅ | |
| `overtimeHours` | Number | ❌ | |
| **earnings array** | | ❌ | |
| `earnings[].component` | Text | ✅ | "Basic", "HRA", "Bonus" |
| `earnings[].amount` | Number | ✅ | |
| **deductions array** | | ❌ | |
| `deductions[].component` | Text | ✅ | "PF Employee", "TDS", "Loan EMI" |
| `deductions[].amount` | Number | ✅ | |
| `loanDeduction` | Number | ❌ | Auto-calculated from active loans |
| `grossPay` | Number | ✅ | Sum of all earnings |
| `totalDeductions` | Number | ✅ | Sum of all deductions |
| `netPay` | Number | ✅ | grossPay − totalDeductions |
| `status` | Select | ✅ | `draft` \| `approved` \| `paid` |
| `paymentDate` | Date | ❌ | |
| `paymentReference` | Text | ❌ | Bank transfer ref / cheque no |
| `notes` | Textarea | ❌ | |

> **Unique constraint:** `(employee, payrollPeriod)`

---

### 14. `loans` — Employee Loans & Advances

| Field | Type | Required | Notes |
|---|---|---|---|
| `employee` | Relationship → `employees` | ✅ | |
| `type` | Select | ✅ | `loan` \| `advance` |
| `amount` | Number | ✅ | Principal amount disbursed |
| `disbursedOn` | Date | ✅ | |
| `disbursedBy` | Relationship → `users` | ✅ | |
| `purpose` | Textarea | ❌ | |
| `repaymentType` | Select | ✅ | `lump-sum` \| `emi` |
| `emiAmount` | Number | ❌ | Monthly deduction (if EMI) |
| `emiStartMonth` | Number | ❌ | 1–12 |
| `emiStartYear` | Number | ❌ | |
| `totalRepaid` | Number | ✅ | Auto-updated. Default: 0 |
| `remainingBalance` | Number | ✅ | amount − totalRepaid |
| `status` | Select | ✅ | `active` \| `closed` \| `written-off` |

---

### 15. `loanTransactions` — Debit/Credit Log

| Field | Type | Required | Notes |
|---|---|---|---|
| `loan` | Relationship → `loans` | ✅ | |
| `employee` | Relationship → `employees` | ✅ | Denormalized for queries |
| `payrollRecord` | Relationship → `payrollRecords` | ❌ | If deducted via payroll |
| `transactionDate` | Date | ✅ | |
| `amount` | Number | ✅ | |
| `type` | Select | ✅ | `debit` (loan given) \| `credit` (repayment received) |
| `notes` | Text | ❌ | |

---

### 16. `holidays` — Holiday Calendar

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | "Diwali", "Republic Day" |
| `date` | Date | ✅ | |
| `type` | Select | ✅ | `national` \| `regional` \| `optional` \| `company` |
| `isOptional` | Checkbox | ✅ | Employee can choose to avail or not |
| `year` | Number | ✅ | For year-based filtering |

---

## Module 2 — Project & Task Management

### 17. `clients` — Client Master

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | "Rajan Shah" |
| `company` | Text | ❌ | If corporate client |
| `email` | Email | ❌ | |
| `phone` | Text | ❌ | |
| `address.line1` | Text | ❌ | |
| `address.city` | Text | ❌ | |
| `address.state` | Text | ❌ | |
| `contactPerson` | Text | ❌ | Primary contact if company |
| `status` | Select | ✅ | `active` \| `inactive` \| `prospect` |
| `notes` | Textarea | ❌ | |

---

### 18. `projects` — Project Master

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | "Kapoor Bungalow - Living Room" |
| `code` | Text | ✅ | Auto-gen `PRJ-001`. Unique. |
| `client` | Relationship → `clients` | ✅ | |
| `projectManager` | Relationship → `employees` | ✅ | |
| `team` | Relationship → `employees` (many) | ❌ | All assigned members |
| `description` | Richtext | ❌ | |
| `projectType` | Select | ✅ | `residential` \| `commercial` \| `hospitality` \| `office` |
| `phase` | Select | ✅ | `consultation` \| `concept-design` \| `design-development` \| `procurement` \| `execution` \| `handover` |
| `status` | Select | ✅ | `not-started` \| `active` \| `on-hold` \| `completed` \| `cancelled` |
| `priority` | Select | ✅ | `low` \| `medium` \| `high` \| `urgent` |
| `startDate` | Date | ✅ | |
| `expectedEndDate` | Date | ✅ | |
| `actualEndDate` | Date | ❌ | Auto-set when status → `completed` |
| `budget.estimated` | Number | ❌ | ₹ |
| `budget.actual` | Number | ❌ | ₹ computed from expenses + payroll |
| **site location group** | | | |
| `siteLocation.address` | Text | ❌ | |
| `siteLocation.latitude` | Number | ❌ | |
| `siteLocation.longitude` | Number | ❌ | |
| `siteLocation.radiusMeters` | Number | ❌ | Geofence radius. Default: 100m |
| `attachments` | Upload → `media` (many) | ❌ | Floor plans, moodboards, site photos |
| `notes` | Textarea | ❌ | |

---

### 19. `tasks` — Project Tasks 🔄 [Gap 4, 6, 7, 8 Fixes]

| Field | Type | Required | Notes |
|---|---|---|---|
| `title` | Text | ✅ | |
| `project` | Relationship → `projects` | ✅ | |
| `parentTask` | Relationship → `tasks` | ❌ | For sub-tasks |
| `description` | Richtext | ❌ | |
| `assignedTo` | Relationship → `employees` (many) | ✅ | Cross-team support |
| `createdBy` | Relationship → `users` | ✅ | Auto-set via hook |
| `status` | Select | ✅ | `todo` \| `in-progress` \| `review` \| `blocked` \| `completed` \| `cancelled` |
| `progressPercent` | Number | ❌ | **[Gap 4]** 0–100. Auto-set to 100 on completion. |
| `priority` | Select | ✅ | `low` \| `medium` \| `high` \| `urgent` |
| `phase` | Select | ❌ | Override project phase for this task |
| `dueDate` | Date | ✅ | |
| `startDate` | Date | ❌ | |
| `completedAt` | Date | ❌ | Auto-set when status → `completed` |
| `estimatedHours` | Number | ❌ | |
| `loggedHours` | Number | ❌ | Auto-summed from `timeEntries` via hook |
| `reminderSentAt` | Date | ❌ | **[Gap 6]** Tracks when last overdue reminder was sent. Prevents duplicates. |
| `isRecurring` | Checkbox | ❌ | |
| `recurringPattern` | Select | ❌ | `daily` \| `weekly` \| `monthly` — visible if isRecurring |
| `recurringEndDate` | Date | ❌ | **[Gap 8]** When recurrence stops. Null = indefinite. |
| `lastGeneratedAt` | Date | ❌ | **[Gap 8]** When last child task was auto-created. |
| `sourceTask` | Relationship → `tasks` | ❌ | **[Gap 8]** Auto-generated tasks point to their template. |
| `dependsOn` | Relationship → `tasks` (many) | ❌ | This task is blocked by these tasks |
| **task location group** | | | For geofenced field tasks |
| `taskLocation.required` | Checkbox | ❌ | Employee must be at location to complete |
| `taskLocation.latitude` | Number | ❌ | |
| `taskLocation.longitude` | Number | ❌ | |
| `taskLocation.radiusMeters` | Number | ❌ | |
| **completionProof group** | | | **[Gap 7]** Geotagging on completion |
| `completionProof.latitude` | Number | ❌ | GPS when employee marked complete |
| `completionProof.longitude` | Number | ❌ | |
| `completionProof.timestamp` | Date | ❌ | When completed was marked |
| `completionProof.photos` | Upload → `media` (many) | ❌ | Field photos as proof |
| `attachments` | Upload → `media` (many) | ❌ | General task attachments |
| `tags` | Text (array) | ❌ | For grouping/filtering |

> **Hook — Recurring Task Auto-Generation [Gap 8]:** `afterChange` on status → `completed`: if `isRecurring` and `recurringEndDate` not passed → create next task instance, set `lastGeneratedAt`, `sourceTask`.  
> **Hook — Auto Reminder [Gap 6]:** Payload Jobs Queue daily cron: query tasks where `dueDate < today` AND `status != completed` AND `reminderSentAt` is older than 24h → create `notifications` → update `reminderSentAt`.

---

### 20. `taskComments` — Task Discussion Thread

| Field | Type | Required | Notes |
|---|---|---|---|
| `task` | Relationship → `tasks` | ✅ | |
| `author` | Relationship → `users` | ✅ | Auto-set from session |
| `content` | Richtext | ✅ | |
| `attachments` | Upload → `media` (many) | ❌ | |
| `createdAt` | Date | ✅ | Auto |

---

### 21. `timeEntries` — Billable Time Logs

| Field | Type | Required | Notes |
|---|---|---|---|
| `task` | Relationship → `tasks` | ✅ | |
| `employee` | Relationship → `employees` | ✅ | |
| `date` | Date | ✅ | |
| `hoursLogged` | Number | ✅ | Min: 0.25, Max: 24 |
| `description` | Textarea | ❌ | What was done |
| `isBillable` | Checkbox | ✅ | Default: true |

---

### 22. `milestones` — Project Milestones

| Field | Type | Required | Notes |
|---|---|---|---|
| `project` | Relationship → `projects` | ✅ | |
| `name` | Text | ✅ | "Client Design Approval", "Site Handover" |
| `dueDate` | Date | ✅ | |
| `status` | Select | ✅ | `upcoming` \| `achieved` \| `missed` |
| `description` | Textarea | ❌ | |
| `achievedAt` | Date | ❌ | Auto-set when status → `achieved` |

---

## Module 3 — Billing & Accounting

### 23. `invoices` — Client Invoices (Income Side)

| Field | Type | Required | Notes |
|---|---|---|---|
| `invoiceNumber` | Text | ✅ | Auto-gen `INV-001`. Unique. |
| `client` | Relationship → `clients` | ✅ | |
| `project` | Relationship → `projects` | ❌ | Optional project link |
| `issueDate` | Date | ✅ | |
| `dueDate` | Date | ✅ | |
| `status` | Select | ✅ | `draft` \| `sent` \| `partially-paid` \| `paid` \| `overdue` \| `cancelled` |
| `subtotal` | Number | ✅ | Auto-computed from `invoiceItems` |
| `taxPercent` | Number | ❌ | GST %. Default from companySettings |
| `taxAmount` | Number | ❌ | Auto-computed |
| `totalAmount` | Number | ✅ | subtotal + taxAmount |
| `paidAmount` | Number | ✅ | Auto-updated from `payments`. Default: 0 |
| `balanceDue` | Number | ✅ | totalAmount − paidAmount |
| `currency` | Text | ✅ | Default: `INR` |
| `notes` | Textarea | ❌ | Payment terms, bank details for client |
| `attachments` | Upload → `media` (many) | ❌ | |

---

### 24. `invoiceItems` — Line Items

| Field | Type | Required | Notes |
|---|---|---|---|
| `invoice` | Relationship → `invoices` | ✅ | |
| `description` | Text | ✅ | "Interior Design - Living Room" |
| `quantity` | Number | ✅ | |
| `unit` | Text | ❌ | "hrs", "sqft", "nos", "lumpsum" |
| `unitPrice` | Number | ✅ | |
| `amount` | Number | ✅ | qty × unitPrice. Auto-computed. |

---

### 25. `payments` — Invoice Payment Records

| Field | Type | Required | Notes |
|---|---|---|---|
| `invoice` | Relationship → `invoices` | ✅ | |
| `client` | Relationship → `clients` | ✅ | Denormalized for quick queries |
| `paymentDate` | Date | ✅ | |
| `amount` | Number | ✅ | |
| `paymentMode` | Select | ✅ | `bank-transfer` \| `cash` \| `cheque` \| `upi` \| `card` |
| `reference` | Text | ❌ | Transaction ID / cheque no |
| `notes` | Textarea | ❌ | |

> **Hook:** `afterChange` → updates `invoices.paidAmount` and recalculates `balanceDue` + updates invoice status.

---

### 26. `expenseCategories` — Expense Category Master 🆕 [Gap 9 Fix]

| Field | Type | Required | Notes |
|---|---|---|---|
| `name` | Text | ✅ | "Site Materials", "Subcontractor", "CAD Software" |
| `type` | Select | ✅ | `operational` \| `project-specific` \| `fixed-overhead` |
| `isActive` | Checkbox | ✅ | Default: true |

---

### 27. `expenses` — Business Expenses (Spending Side) 🆕 [Gap 5 Fix]

| Field | Type | Required | Notes |
|---|---|---|---|
| `title` | Text | ✅ | "Office Supplies - April" |
| `category` | Relationship → `expenseCategories` | ✅ | |
| `project` | Relationship → `projects` | ❌ | If project-specific |
| `amount` | Number | ✅ | |
| `expenseDate` | Date | ✅ | |
| `paidBy` | Relationship → `users` | ✅ | Who made the payment |
| `paymentMode` | Select | ✅ | `bank-transfer` \| `cash` \| `upi` \| `card` |
| `vendor` | Text | ❌ | Vendor/supplier name |
| `reference` | Text | ❌ | Bill/invoice number |
| `receipt` | Upload → `media` | ❌ | Receipt photo |
| `notes` | Textarea | ❌ | |

---

## Cross-Module — Notifications

### 28. `notifications` — In-App Notification Feed

| Field | Type | Required | Notes |
|---|---|---|---|
| `recipient` | Relationship → `users` | ✅ | |
| `type` | Select | ✅ | `task-assigned` \| `task-overdue` \| `task-completed` \| `task-commented` \| `leave-approved` \| `leave-rejected` \| `attendance-correction-approved` \| `payroll-generated` \| `invoice-sent` \| `payment-received` |
| `title` | Text | ✅ | Short title e.g. "New Task Assigned" |
| `message` | Textarea | ✅ | Full message |
| `relatedTo` | Relationship (polymorphic) | ❌ | Links to task / leaveRequest / payrollRecord / invoice |
| `isRead` | Checkbox | ✅ | Default: false |
| `readAt` | Date | ❌ | Set when employee opens notification |

> **Creation triggers (via `afterChange` hooks):**
> - Task created/assigned → notify assignees
> - Task status → `completed` → notify createdBy
> - Leave approved/rejected → notify employee
> - Attendance correction approved → notify employee  
> - Payroll record published → notify employee
> - **Daily cron job (Payload Jobs Queue):** overdue tasks → notify assignees (rate-limited by `reminderSentAt`)

---

## Global — `companySettings`

| Section | Field | Type | Default | Notes |
|---|---|---|---|---|
| **Company** | `companyName` | Text | — | |
| | `logo` | Upload → `media` | — | |
| | `timezone` | Text | `Asia/Kolkata` | |
| | `currency` | Text | `INR` | |
| **Attendance** | `workingHoursPerDay` | Number | 8 | |
| | `geofencingMode` | Select | `track-only` | `off` \| `track-only` \| `enforce` |
| **Payroll** | `payrollCycleDay` | Number | 30 | Day of month payroll is run |
| | `overtimeRateMultiplier` | Number | 1.5 | **[G17]** e.g. 1.5 = 1.5× base hourly rate |
| | `pfEnabled` | Checkbox | true | |
| | `pfEmployeePercent` | Number | 12 | |
| | `pfEmployerPercent` | Number | 12 | |
| | `pfApplicableAbove` | Number | 15000 | ₹ basic threshold |
| | `esiEnabled` | Checkbox | false | |
| | `tdsEnabled` | Checkbox | false | |
| **Salary Defaults** | `defaultSalaryComponents[]` | Array | — | Company-wide default components |
| | `.name` | Text | — | |
| | `.type` | Select | — | `earning` \| `deduction` |
| | `.valueType` | Select | — | `fixed` \| `percent-of-basic` |
| | `.value` | Number | — | |
| **Billing** | `gstNumber` | Text | — | Firm's GSTIN |
| | `gstPercent` | Number | 18 | Default GST % |
| | `invoicePrefix` | Text | `INV` | |
| | `invoiceFooterNote` | Textarea | — | Bank details / payment terms |
| **Notifications** | `whatsappEnabled` | Checkbox | false | Phase 2 |
| | `whatsappApiKey` | Text | — | Meta Cloud API |
| | `whatsappPhoneNumberId` | Text | — | |

---

## Final Collection Master Table

| # | Slug | Module | Gap Fixed |
|---|---|---|---|
| 1 | `employees` | HR | Gap 2: designation → relationship |
| 2 | `designations` | HR | 🆕 Gap 2 |
| 3 | `departments` | HR | — |
| 4 | `locations` | HR / Attendance | — |
| 5 | `shifts` | Attendance | — |
| 6 | `employeeShiftAssignments` | Attendance | — |
| 7 | `attendanceLogs` | Attendance | 🔄 Gap 3: shiftEntries[] array |
| 8 | `attendanceCorrectionRequests` | Attendance | 🆕 Gap 1 |
| 9 | `leaveTypes` | Attendance | — |
| 10 | `leaveRequests` | Attendance | — |
| 11 | `leaveBalances` | Attendance | — |
| 12 | `payrollPeriods` | Payroll | — |
| 13 | `payrollRecords` | Payroll | — |
| 14 | `loans` | Payroll | — |
| 15 | `loanTransactions` | Payroll | — |
| 16 | `holidays` | Payroll | — |
| 17 | `clients` | Projects / Billing | — |
| 18 | `projects` | Projects | — |
| 19 | `tasks` | Projects | 🔄 Gaps 4, 6, 7, 8 |
| 20 | `taskComments` | Projects | — |
| 21 | `timeEntries` | Projects | — |
| 22 | `milestones` | Projects | — |
| 23 | `invoices` | Billing | — |
| 24 | `invoiceItems` | Billing | — |
| 25 | `payments` | Billing | — |
| 26 | `expenseCategories` | Accounting | 🆕 Gap 9 |
| 27 | `expenses` | Accounting | 🆕 Gap 5 |
| 28 | `notifications` | Both | — |
| G1 | `companySettings` (Global) | All | **[G18]** Must add `globals: [CompanySettings]` to `payload.config.ts` |

**Total: 28 collections + 1 Global**  
*(4 existing: users, roles, permissions, media — not counted above)*

---

## Gap Fixes — Additional Details

### G11: Offline Punch Sync (was Gap C1)

> This is primarily a **frontend concern**. The backend only needs to accept an optional `deviceTime` field.

**Backend support:**
- `shiftEntries[].punchInDeviceTime` — optional field, stores the client's local time when they punched in
- `shiftEntries[].punchIn` — always set by server (`Date.now()`) as source of truth
- If frontend sends `deviceTime` and it differs from server time by > 5 minutes, store it for admin review
- **Frontend (Phase 2):** Implement local-storage queue for offline punches, sync when connectivity returns

---

### G12: Geofence Track-Only Mode (was Gap C2)

**Logic in `POST /api/attendance/punch-in`:**
```
1. Get companySettings.geofencingMode
2. If 'off' → skip all geo checks, set isWithinGeofence = null
3. If 'track-only':
   - Compare GPS with employee.allowedLocations radii
   - Set isWithinGeofence = true/false
   - If false → create notification to admin: "[Employee] punched in outside allowed location"
   - Punch is still recorded (no block)
4. If 'enforce':
   - Compare GPS with employee.allowedLocations radii
   - If outside → throw 403 "You are outside your allowed location"
   - If inside → set isWithinGeofence = true, proceed
```

---

### G13: Employee Live Status Endpoint (was Gap M1)

```
GET /api/employees/:id/live-status
Auth: Admin or self (employee viewing own status)

Logic:
  1. Fetch today's attendanceLogs for employee
  2. If no log → { status: 'not-punched-in' }
  3. If log exists, check latest shiftEntry:
     - punchOut is null AND no open break → { status: 'working', since: punchIn }
     - punchOut is null AND open break (breakEnd is null) → { status: 'on-break', since: breakStart }
     - punchOut is set → { status: 'punched-out', totalMinutes }
  4. Include: currentShift name, location (if available)

Returns: { status, since?, currentShift?, location?, totalMinutesToday }
```

---

### G14: Multi-Location Attendance Dashboard (was Gap M2)

```
GET /api/attendance/dashboard-by-location?date=2025-04-06
Auth: Admin only

Logic:
  1. Fetch all attendanceLogs for date
  2. For each log, determine location from shiftEntries[0].punchInLocation
     or from employee.allowedLocations[0] as fallback
  3. Group counts by location: present, absent, late, on-leave
  4. Return per-location breakdown + totals

Returns:
  {
    locations: [
      { locationId, locationName, present: 5, absent: 2, late: 1, onLeave: 1 },
      ...
    ],
    totals: { present: 12, absent: 3, late: 2, onLeave: 3 }
  }
```

---

### G15: Leave Cancellation Validation Rules (was Gap M3)

**Added to `leaveRequests` `beforeChange` hook:**
```
beforeChange (status → 'cancelled'):
  1. If previous status was 'pending' → allow freely
  2. If previous status was 'approved':
     a. If startDate > today → allow, restore leaveBalance days
     b. If startDate <= today → block with error "Cannot cancel past/ongoing leave. Contact admin."
        (Admin with 'leaveRequests:update' permission can override)
  3. When restoring attendanceLogs:
     - Only update logs where status = 'on-leave' AND shiftEntries is empty
     - Never delete/modify logs that have real punch data (shiftEntries with punchIn)
     - Set those empty logs back to status = 'absent'
```

---

### G16: Report Endpoints (was Gap M4)

```
GET /api/reports/attendance-summary
  Query: ?groupBy=department|designation&month=3&year=2025
  Auth: Admin / HR (requires 'reports:attendanceSummary' permission)
  Returns: [
    { group: "Design", present: 120, absent: 15, late: 8, leaveCount: 10, avgHoursPerDay: 7.5 },
    ...
  ]

GET /api/reports/payroll-summary
  Query: ?groupBy=department|designation&month=3&year=2025
  Auth: Admin / HR (requires 'reports:payrollSummary' permission)
  Returns: [
    { group: "Design", headcount: 8, totalGross: 450000, totalDeductions: 55000, totalNet: 395000 },
    ...
  ]

GET /api/reports/organization-overview
  Auth: Admin (requires 'reports:organizationOverview' permission)
  Returns: {
    totalEmployees: 32, activeEmployees: 28, onLeave: 3, terminated: 1,
    activeProjects: 5, completedProjects: 12,
    currentMonthRevenue: 850000, currentMonthExpenses: 320000,
    attendanceRate: 92.5  // % this month
  }
```

---

### G17: Overtime Pay Calculation (was Gap M5)

**New field in `companySettings`:** `overtimeRateMultiplier` (Number, default: 1.5)

**Added to payroll generation logic (`POST /api/payroll/generate`):**
```
For each employee:
  e. Compute overtime pay:
     - hourlyRate = employee.salary.base / workingDaysInMonth / workingHoursPerDay
     - overtimePay = hourlyRate × overtimeHours × companySettings.overtimeRateMultiplier
     - If overtimePay > 0: add to earnings[] as { component: 'Overtime', amount: overtimePay }
```

---

### G19: `createdBy` Field Conflict (was Gap L2)

`modifyCollection()` already auto-adds `createdBy` and `updatedBy` to every collection, with a `beforeChange` hook that sets them from `req.user.id`.

**Resolution:** The `tasks` collection definition must **NOT** include a `createdBy` field — it's already injected automatically. The existing `modifyCollection()` hook handles setting it on create. No code change needed in the plan — just an implementation note.

---

### G20: Soft-Delete Strategy (was Gap L4)

**Pattern:**
- Collections **with `status` field** (employees, projects, tasks, invoices, loans, etc.): use status-based archival (`terminated`, `cancelled`, `closed`). No hard delete — `delete` permission set to `false` via RBAC.
- Collections **without `status` field** (taskComments, timeEntries, invoiceItems, loanTransactions): hard delete is allowed but controlled via RBAC `delete` permission. Only admin roles get `{slug}:delete`.
- The `modifyCollection()` already wraps `delete` access via `setAccessControl()`, so deletes are permission-controlled.

---

### G21: Holidays API for Employees (was Gap L5)

`holidays` collection gets `holidays:read` permission assigned to all roles (including Employee). No custom endpoint needed — employees use standard Payload REST:
```
GET /api/holidays?where[year][equals]=2025&sort=date
```
This works because Payload auto-generates REST endpoints, and the RBAC system grants `holidays:read` to the Employee role.

---

### L3: `saveToJWT` for Roles

**Implementation note:** Add `saveToJWT: true` to the `role` field in `Users.ts` to include role IDs in the JWT token. Full permissions are still looked up at runtime by `setAccessControl()`, but having role IDs in JWT avoids an extra DB query for the role lookup step.

---

### L6: Vercel Cron — Batch Strategy

All scheduled checks are batched into **one daily cron job** (`check-overdue-tasks`). This job handles:
1. Overdue task notifications (rate-limited by `reminderSentAt`)
2. Missed milestone auto-status update
3. Any future scheduled checks

Vercel free tier supports this (1 cron/day is sufficient since all checks are batched).
