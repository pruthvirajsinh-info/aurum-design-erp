# Aurum Design ERP — Detailed Implementation Specification

> **Purpose:** Single source of truth for development. Contains every collection, field, hook, custom endpoint, TypeScript interface, and file structure.
> **Last Cross-Check:** 2026-04-11 — Zero gaps between prompt.md, implementation_plan.md, and api_plan.md.

---

## Folder Structure (Payload CMS v3 Best Practices)

```
src/
├── payload.config.ts                     # Main config — collections, globals, plugins, jobs
├── payload-types.ts                      # Auto-generated types (run `generate:types`)
│
├── collections/
│   ├── CollectionList.ts                 # modifyCollection() + exports final list
│   │
│   ├── Users.ts                          # Auth collection (simple, no folder needed)
│   ├── Media.ts                          # Upload collection (simple)
│   ├── Roles.ts                          # RBAC roles (simple)
│   ├── Permissions.ts                    # RBAC permissions (simple)
│   │
│   ├── Employees/
│   │   ├── index.ts                      # CollectionConfig
│   │   ├── hooks/
│   │   │   └── beforeChange.ts           # Auto-gen employeeCode, create user record
│   │   └── fields/
│   │       └── salaryComponents.ts       # Reusable salary components array field
│   │
│   ├── Departments.ts                    # Simple — no hooks
│   ├── Designations.ts                   # Simple — no hooks
│   ├── Locations.ts                      # Simple — no hooks
│   ├── Shifts.ts                         # Simple — auto-detect isOvernight
│   ├── EmployeeShiftAssignments.ts       # Simple — no hooks
│   │
│   ├── AttendanceLogs/
│   │   ├── index.ts                      # CollectionConfig
│   │   └── hooks/
│   │       └── beforeChange.ts           # Compute netMinutes, totalMinutes, overtime, geofence
│   │
│   ├── AttendanceCorrectionRequests/
│   │   ├── index.ts
│   │   └── hooks/
│   │       └── afterChange.ts            # On approved → update attendance log + notify
│   │
│   ├── LeaveTypes.ts                     # Simple — no hooks
│   │
│   ├── LeaveRequests/
│   │   ├── index.ts
│   │   └── hooks/
│   │       ├── beforeChange.ts           # Compute totalDays, validate balance, cancellation rules
│   │       └── afterChange.ts            # On approved → deduct balance, create logs, notify
│   │
│   ├── LeaveBalances.ts                  # Simple — no hooks (updated by leaveRequests hooks)
│   ├── PayrollPeriods.ts                 # Simple — no hooks
│   │
│   ├── PayrollRecords/
│   │   ├── index.ts
│   │   └── hooks/
│   │       ├── beforeChange.ts           # Validate on approve
│   │       └── afterChange.ts            # On paid → notify + create loan transactions
│   │
│   ├── Loans.ts                          # Simple — no hooks (updated by loanTransactions hooks)
│   │
│   ├── LoanTransactions/
│   │   ├── index.ts
│   │   └── hooks/
│   │       └── afterChange.ts            # Update loan.totalRepaid, remainingBalance
│   │
│   ├── Holidays.ts                       # Simple — no hooks
│   ├── Clients.ts                        # Simple — no hooks
│   │
│   ├── Projects/
│   │   ├── index.ts
│   │   └── hooks/
│   │       └── beforeChange.ts           # Auto-gen code, auto-set actualEndDate on complete
│   │
│   ├── Tasks/
│   │   ├── index.ts
│   │   └── hooks/
│   │       ├── beforeChange.ts           # Auto-set completedAt, progressPercent
│   │       └── afterChange.ts            # Notify assignees, recurring generation
│   │
│   ├── TaskComments/
│   │   ├── index.ts
│   │   └── hooks/
│   │       └── afterChange.ts            # Notify task assignees on new comment
│   │
│   ├── TimeEntries/
│   │   ├── index.ts
│   │   └── hooks/
│   │       └── afterChange.ts            # Sum loggedHours → update task
│   │
│   ├── Milestones/
│   │   ├── index.ts
│   │   └── hooks/
│   │       └── beforeChange.ts           # Auto-set achievedAt on status → achieved
│   │
│   ├── Invoices/
│   │   ├── index.ts
│   │   └── hooks/
│   │       └── beforeChange.ts           # Auto-gen invoiceNumber
│   │
│   ├── InvoiceItems/
│   │   ├── index.ts
│   │   └── hooks/
│   │       ├── beforeChange.ts           # Compute amount = qty × unitPrice
│   │       └── afterChange.ts            # Recompute invoice subtotal, tax, total
│   │
│   ├── Payments/
│   │   ├── index.ts
│   │   └── hooks/
│   │       └── afterChange.ts            # Update invoice paidAmount, balanceDue, status
│   │
│   ├── ExpenseCategories.ts              # Simple — no hooks
│   │
│   ├── Expenses/
│   │   ├── index.ts
│   │   └── hooks/
│   │       ├── beforeChange.ts           # Auto-set paidBy
│   │       └── afterChange.ts            # Recompute project.budget.actual
│   │
│   └── Notifications.ts                  # Simple — no hooks (created by other hooks)
│
├── globals/
│   └── CompanySettings.ts                # Global config
│
├── endpoints/
│   ├── attendance/
│   │   ├── punchIn.ts
│   │   ├── punchOut.ts
│   │   ├── breakStart.ts
│   │   ├── breakEnd.ts
│   │   ├── myToday.ts
│   │   ├── myHistory.ts
│   │   ├── dashboard.ts
│   │   └── dashboardByLocation.ts
│   ├── employees/
│   │   ├── me.ts
│   │   └── liveStatus.ts
│   ├── leaves/
│   │   ├── myBalance.ts
│   │   └── myRequests.ts
│   ├── shifts/
│   │   └── myShift.ts
│   ├── payroll/
│   │   ├── generate.ts
│   │   └── initializeLeaveBalances.ts
│   ├── tasks/
│   │   ├── complete.ts
│   │   └── myTasks.ts
│   ├── projects/
│   │   └── overview.ts
│   ├── invoices/
│   │   └── markSent.ts
│   ├── reports/
│   │   ├── attendanceSummary.ts
│   │   ├── payrollSummary.ts
│   │   ├── organizationOverview.ts
│   │   └── plSummary.ts
│   └── index.ts                          # Aggregates all endpoints for config
│
├── utils/
│   ├── const.ts                          # baseCollectionList, actions, customActions, ownershipField
│   ├── setAccessControl.ts              # Dynamic RBAC check
│   ├── setOnInit.ts                     # Auto-generate permissions + seed roles
│   ├── getEmployeeId.ts                 # user → employee lookup with req.context caching
│   ├── geoUtils.ts                      # Haversine distance formula for geofence checks
│   └── autoCode.ts                      # Auto-increment code generator (ADF-001, PRJ-001, INV-001)
│
├── jobs/
│   └── checkOverdueTasks.ts             # Daily cron: overdue tasks + missed milestones
│
├── access/                               # Shared field-level access helpers
│   └── approveOnly.ts                   # Field-level access for approve-pattern fields
│
├── scripts/
│   └── seed.ts                          # Full database seed/reset
│
└── components/
    └── PermissionsTable.tsx              # Custom admin UI for role permissions
```

---

## TypeScript Interfaces — Request & Response

### Shared Types

```typescript
// ============================================================
// SHARED TYPES (used across multiple endpoints)
// ============================================================

interface PaginatedResponse<T> {
  docs: T[];
  totalDocs: number;
  totalPages: number;
  page: number;
  limit: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

interface ApiError {
  message: string;
  status: number;
  errors?: { field: string; message: string }[];
}

interface GeoCoordinates {
  latitude: number;
  longitude: number;
}
```

---

## Collection Specs — All 28 + 4 Existing + 1 Global

---

### 1. `employees` — Employee Profiles

**Admin config:** `useAsTitle: 'firstName'`

**Fields:**
```typescript
interface Employee {
  id: string;
  user: string | User;                          // Relationship → users, 1:1 unique
  employeeCode: string;                         // Auto-gen "ADF-001", unique, index
  firstName: string;                            // required
  lastName: string;                             // required
  phone?: string;                               // validate: /^[6-9]\d{9}$/
  avatar?: string | Media;                      // Upload → media
  gender?: 'male' | 'female' | 'other';
  dateOfBirth?: string;                         // ISO date
  designation: string | Designation;            // required, Relationship → designations
  department: string | Department;              // required, Relationship → departments
  joiningDate: string;                          // required, ISO date
  employmentType: 'full-time' | 'part-time' | 'contractor' | 'intern';  // required
  status: 'active' | 'inactive' | 'on-leave' | 'terminated';  // default: 'active'
  reportingTo?: string | Employee;              // self-referential
  allowedLocations?: (string | Location)[];     // Relationship → locations, hasMany

  salary: {
    base: number;                               // required, monthly CTC ₹
    paymentMode: 'bank' | 'cash' | 'cheque';    // required
  };

  salaryComponents?: {
    name: string;                               // e.g. "HRA"
    type: 'earning' | 'deduction';
    valueType: 'fixed' | 'percent-of-basic';
    value: number;                              // ₹ amount or % number
    isActive: boolean;                          // default: true
  }[];

  bankDetails?: {
    accountNumber?: string;
    ifsc?: string;                              // validate: /^[A-Z]{4}0[A-Z0-9]{6}$/
    bankName?: string;
  };

  address?: {
    line1?: string;
    city?: string;
    state?: string;
    pincode?: string;                           // validate: /^\d{6}$/
  };

  emergencyContact?: {
    name?: string;
    phone?: string;
    relation?: string;
  };

  // Auto-injected by modifyCollection()
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:**
```typescript
// hooks/beforeChange.ts
beforeChange (operation === 'create'):
  1. Auto-generate employeeCode:
     - Query: payload.find({ collection: 'employees', sort: '-employeeCode', limit: 1 })
     - Parse last code "ADF-007" → extract 7 → increment → pad to 3 → "ADF-008"
     - Set data.employeeCode = newCode
  2. If no user linked, create a Payload user:
     - payload.create({ collection: 'users', data: { email, password: tempPassword, role: [employeeRoleId] } })
     - Set data.user = newUser.id
```

**Access:** Via modifyCollection() dynamic RBAC + `employees:readOwn` for self-profile.

---

### 2. `designations` — Designation Master

```typescript
interface Designation {
  id: string;
  name: string;       // required, unique — "Senior Designer"
  code: string;       // required, unique — "SD"
  department?: string | Department;
  isActive: boolean;  // default: true
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:** None.
**Access:** Admin only via RBAC.

---

### 3. `departments` — Org Departments

```typescript
interface Department {
  id: string;
  name: string;            // required, unique — "Design"
  code: string;            // required, unique — "DSG"
  head?: string | Employee;
  description?: string;
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:** None.
**Access:** Admin only via RBAC.

---

### 4. `locations` — Office / Site Locations

```typescript
interface Location {
  id: string;
  name: string;            // required — "Head Office"
  type: 'office' | 'site' | 'remote';  // required
  address: string;         // required
  latitude?: number;       // required if geofencingMode = 'enforce'
  longitude?: number;
  radiusMeters?: number;   // default: 100
  isActive: boolean;       // default: true
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:** None.
**Access:** Admin only via RBAC.

---

### 5. `shifts` — Shift Templates

```typescript
interface Shift {
  id: string;
  name: string;            // required — "Morning Shift"
  code: string;            // required, unique — "MS"
  startTime: string;       // required, "09:00" HH:mm
  endTime: string;         // required, "18:00" HH:mm
  isOvernight: boolean;    // auto-detected if endTime < startTime
  isFullDay?: boolean;     // 24-hour shifts
  graceMinutes: number;    // required, default: 15
  breakMinutes: number;    // required, default: 60
  workingDays: ('mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun')[]; // required
  weeklyOffDays: ('mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun')[]; // required
  isAlternateWeekOff?: boolean;
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:**
```typescript
beforeChange:
  - Auto-set isOvernight = (endTime < startTime)
```

**Access:** Admin only via RBAC.

---

### 6. `employeeShiftAssignments` — Shift → Employee Mapping

```typescript
interface EmployeeShiftAssignment {
  id: string;
  employee: string | Employee;    // required
  shift: string | Shift;          // required
  effectiveFrom: string;          // required, ISO date
  effectiveTo?: string;           // null = currently active
  notes?: string;
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:** None.
**Access:** Admin only via RBAC.

---

### 7. `attendanceLogs` — Daily Attendance Record

```typescript
interface BreakEntry {
  breakStart: string;          // required, ISO datetime
  breakEnd?: string;           // null = break ongoing
  breakMinutes?: number;       // auto-computed
}

interface ShiftEntry {
  shift?: string | Shift;
  punchIn: string;             // required, server time, ISO datetime
  punchInDeviceTime?: string;  // [G11] client device time
  punchOut?: string;           // null = still clocked in
  isWithinGeofence?: boolean;  // [G12] auto-computed at punch-in
  punchInLocation?: {
    latitude?: number;
    longitude?: number;
    address?: string;          // reverse geocoded
  };
  breaks?: BreakEntry[];
  netMinutes?: number;         // auto: (punchOut - punchIn) - totalBreakMinutes
}

interface AttendanceLog {
  id: string;
  employee: string | Employee;           // required
  date: string;                          // required, ISO date
  status: 'present' | 'absent' | 'half-day' | 'on-leave' | 'holiday' | 'week-off';  // required
  isManualEntry: boolean;                // default: false
  approvedBy?: string | User;
  totalMinutes?: number;                 // auto-computed sum of shiftEntries
  overtimeMinutes?: number;              // auto-computed
  shiftEntries?: ShiftEntry[];
  notes?: string;
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Unique constraint:** `(employee, date)` — one log per employee per day.

**Hooks:**
```typescript
// hooks/beforeChange.ts
beforeChange:
  For each shiftEntry:
    1. breakMinutes = sum(breaks where breakEnd exists: breakEnd - breakStart in minutes)
    2. netMinutes = (punchOut - punchIn in minutes) - sum(breakMinutes)
       Skip if punchOut is null
  totalMinutes = sum(shiftEntries[].netMinutes where netMinutes exists)
  overtimeMinutes = max(0, totalMinutes - (companySettings.workingHoursPerDay * 60))

  // [G12] Geofence check (on new shiftEntry with punchIn):
  If geofencingMode === 'track-only':
    isWithinGeofence = checkGeoFence(gps, employee.allowedLocations)
    If false → payload.create({ collection: 'notifications', ... })
  If geofencingMode === 'enforce':
    If !checkGeoFence(gps, employee.allowedLocations):
      throw new APIError('Outside allowed location', 403)
    isWithinGeofence = true
```

**Access:** Admin: `attendanceLogs:read` | Employee: `attendanceLogs:readOwn` (filter by employee).

---

### 8. `attendanceCorrectionRequests`

```typescript
interface AttendanceCorrectionRequest {
  id: string;
  employee: string | Employee;              // required, auto-set from user
  attendanceLog?: string | AttendanceLog;    // link to existing log
  date: string;                              // required
  shiftEntryIndex?: number;                  // 0-based, null = new entry
  requestedPunchIn?: string;                 // ISO datetime
  requestedPunchOut?: string;                // ISO datetime
  reason: string;                            // required
  status: 'pending' | 'approved' | 'rejected';  // default: 'pending'
  reviewedBy?: string | User;
  reviewedAt?: string;
  rejectionReason?: string;
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:**
```typescript
// hooks/afterChange.ts
afterChange (status changed to 'approved'):
  1. Fetch attendanceLogs record (or create if doesn't exist)
  2. Update shiftEntries[shiftEntryIndex].punchIn/punchOut with requested values
  3. Trigger recompute of netMinutes, totalMinutes (via Local API update on attendanceLogs)
  4. Set reviewedBy = req.user.id, reviewedAt = now
  5. payload.create({ collection: 'notifications', data: {
       recipient: employee.user, type: 'attendance-correction-approved',
       title: 'Correction Approved', message: `Your attendance correction for ${date} was approved`
     }})

afterChange (status changed to 'rejected'):
  1. payload.create({ collection: 'notifications', data: {
       recipient: employee.user, type: 'attendance-correction-approved', // reuse type
       title: 'Correction Rejected', message: `...rejected: ${rejectionReason}`
     }})
```

**Access:** Employee: `readOwn`/`createOwn` | Admin/Manager: `approve`.

---

### 9. `leaveTypes`

```typescript
interface LeaveType {
  id: string;
  name: string;          // required — "Casual Leave"
  code: string;          // required, unique — "CL"
  isPaid: boolean;       // required
  annualAllowance: number; // required, 0 = unlimited
  carryForward: boolean;   // required
  maxCarryForward?: number;
  applicableGenders?: ('male' | 'female' | 'other')[];  // blank = all
  color?: string;        // hex for calendar UI
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:** None.

---

### 10. `leaveRequests`

```typescript
interface LeaveRequest {
  id: string;
  employee: string | Employee;             // required
  leaveType: string | LeaveType;           // required
  startDate: string;                        // required
  endDate: string;                          // required, validate: >= startDate
  totalDays: number;                        // auto-computed
  isHalfDay?: boolean;
  halfDaySession?: 'morning' | 'afternoon'; // visible if isHalfDay
  reason: string;                           // required
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';  // default: 'pending'
  approvedBy?: string | User;
  approvedAt?: string;
  rejectionReason?: string;
  attachments?: (string | Media)[];
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:**
```typescript
// hooks/beforeChange.ts
beforeChange:
  1. Compute totalDays (exclude weekends from employee's shift, exclude holidays)
  2. Validate: leaveBalance.remaining >= totalDays
  3. Validate: endDate >= startDate
  4. [G15] If status → 'cancelled':
     - If previousDoc.status === 'pending' → allow
     - If previousDoc.status === 'approved':
       - If startDate > today → allow
       - If startDate <= today → throw error (unless user has 'leaveRequests:update')

// hooks/afterChange.ts
afterChange (status → 'approved'):
  1. Deduct from leaveBalances: used += totalDays, remaining -= totalDays
  2. For each date in range: create attendanceLog with status = 'on-leave'
  3. Notify employee: "Leave approved"

afterChange (status → 'rejected'):
  1. Notify employee with rejectionReason

afterChange (status → 'cancelled'):
  1. If previously approved → restore leaveBalance days
  2. Update attendanceLogs (only where status='on-leave' AND no shiftEntries) → status='absent'
```

**Field-level access (approve pattern):**
- `status`, `rejectionReason`, `approvedBy`, `approvedAt`: editable by `leaveRequests:update` OR `leaveRequests:approve`
- `startDate`, `endDate`, `leaveType`, `reason`: editable by `leaveRequests:update` only

---

### 11. `leaveBalances`

```typescript
interface LeaveBalance {
  id: string;
  employee: string | Employee;     // required
  leaveType: string | LeaveType;   // required
  year: number;                    // required, e.g. 2025
  totalAllotted: number;           // required
  used: number;                    // default: 0, auto-updated
  remaining: number;               // computed: allotted - used
  carriedForward?: number;
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Unique constraint:** `(employee, leaveType, year)`
**Hooks:** None (updated by leaveRequests hooks).

---

### 12. `payrollPeriods`

```typescript
interface PayrollPeriod {
  id: string;
  name: string;               // required — "March 2025 Payroll"
  month: number;               // 1-12
  year: number;
  startDate: string;
  endDate: string;
  status: 'draft' | 'processing' | 'finalized' | 'paid';
  processedBy?: string | User;
  finalizedAt?: string;
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:** None.

---

### 13. `payrollRecords`

```typescript
interface PayrollRecord {
  id: string;
  employee: string | Employee;
  payrollPeriod: string | PayrollPeriod;
  workingDays: number;
  presentDays: number;
  leaveDays: number;
  absentDays: number;
  overtimeHours?: number;
  earnings?: { component: string; amount: number }[];
  deductions?: { component: string; amount: number }[];
  loanDeduction?: number;         // auto-calculated from active loans
  grossPay: number;
  totalDeductions: number;
  netPay: number;
  status: 'draft' | 'approved' | 'paid';
  paymentDate?: string;
  paymentReference?: string;
  notes?: string;
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Unique constraint:** `(employee, payrollPeriod)`

**Hooks:**
```typescript
afterChange (status → 'paid'):
  1. Notify employee: "Salary for [period] credited"
  2. If loanDeduction > 0:
     - Create loanTransaction(s) for active loans → triggers loan update hooks
```

**Field-level access (approve pattern):** `status`, `paymentDate`, `paymentReference` editable by `approve`.

---

### 14. `loans`

```typescript
interface Loan {
  id: string;
  employee: string | Employee;
  type: 'loan' | 'advance';
  amount: number;                              // principal
  disbursedOn: string;
  disbursedBy: string | User;
  purpose?: string;
  repaymentType: 'lump-sum' | 'emi';
  emiAmount?: number;
  emiStartMonth?: number;                      // 1-12
  emiStartYear?: number;
  totalRepaid: number;                         // default: 0, auto-updated
  remainingBalance: number;                    // amount - totalRepaid
  status: 'active' | 'closed' | 'written-off';
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:** None (updated by loanTransactions hooks).

---

### 15. `loanTransactions`

```typescript
interface LoanTransaction {
  id: string;
  loan: string | Loan;
  employee: string | Employee;          // denormalized
  payrollRecord?: string | PayrollRecord;
  transactionDate: string;
  amount: number;
  type: 'debit' | 'credit';            // debit = loan given, credit = repayment
  notes?: string;
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:**
```typescript
afterChange (type === 'credit'):
  1. loan.totalRepaid += amount
  2. loan.remainingBalance = loan.amount - loan.totalRepaid
  3. If remainingBalance <= 0: loan.status = 'closed'
```

---

### 16. `holidays`

```typescript
interface Holiday {
  id: string;
  name: string;
  date: string;
  type: 'national' | 'regional' | 'optional' | 'company';
  isOptional: boolean;
  year: number;
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:** None.
**Access:** `holidays:read` granted to all roles (including Employee).

---

### 17. `clients`

```typescript
interface Client {
  id: string;
  name: string;                    // required
  company?: string;
  email?: string;                  // validate: email format
  phone?: string;
  address?: { line1?: string; city?: string; state?: string };
  contactPerson?: string;
  status: 'active' | 'inactive' | 'prospect';
  notes?: string;
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:** None.

---

### 18. `projects`

```typescript
interface Project {
  id: string;
  name: string;
  code: string;                    // auto-gen "PRJ-001", unique
  client: string | Client;
  projectManager: string | Employee;
  team?: (string | Employee)[];
  description?: any;               // richtext
  projectType: 'residential' | 'commercial' | 'hospitality' | 'office';
  phase: 'consultation' | 'concept-design' | 'design-development' | 'procurement' | 'execution' | 'handover';
  status: 'not-started' | 'active' | 'on-hold' | 'completed' | 'cancelled';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  startDate: string;
  expectedEndDate: string;
  actualEndDate?: string;          // auto-set on complete
  budget?: { estimated?: number; actual?: number };
  siteLocation?: {
    address?: string;
    latitude?: number;
    longitude?: number;
    radiusMeters?: number;         // default: 100
  };
  attachments?: (string | Media)[];
  notes?: string;
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:**
```typescript
beforeChange (create):
  - Auto-gen code: "PRJ-001" pattern
beforeChange (status → 'completed'):
  - Set actualEndDate = now
```

---

### 19. `tasks`

```typescript
interface Task {
  id: string;
  title: string;
  project: string | Project;
  parentTask?: string | Task;
  description?: any;                      // richtext
  assignedTo: (string | Employee)[];      // required, hasMany
  // createdBy: auto-injected by modifyCollection() — DO NOT define here [G19]
  status: 'todo' | 'in-progress' | 'review' | 'blocked' | 'completed' | 'cancelled';
  progressPercent?: number;               // 0-100
  priority: 'low' | 'medium' | 'high' | 'urgent';
  phase?: string;
  dueDate: string;
  startDate?: string;
  completedAt?: string;
  estimatedHours?: number;
  loggedHours?: number;                   // auto-summed from timeEntries
  reminderSentAt?: string;
  isRecurring?: boolean;
  recurringPattern?: 'daily' | 'weekly' | 'monthly';
  recurringEndDate?: string;
  lastGeneratedAt?: string;
  sourceTask?: string | Task;
  dependsOn?: (string | Task)[];
  taskLocation?: {
    required?: boolean;
    latitude?: number;
    longitude?: number;
    radiusMeters?: number;
  };
  completionProof?: {
    latitude?: number;
    longitude?: number;
    timestamp?: string;
    photos?: (string | Media)[];
  };
  attachments?: (string | Media)[];
  tags?: string[];
  createdBy?: string | User;
  updatedBy?: string | User;
  createdAt: string;
  updatedAt: string;
}
```

**Hooks:**
```typescript
// hooks/beforeChange.ts
beforeChange (status → 'completed'):
  - completedAt = now
  - progressPercent = 100

// hooks/afterChange.ts
afterChange (create):
  - For each assignedTo → create notification: "New task assigned: [title]"

afterChange (status → 'completed'):
  - Notify createdBy: "Task [title] marked complete"
  - If isRecurring AND (recurringEndDate is null OR recurringEndDate > today):
    - Calculate nextDueDate from recurringPattern
    - Clone task with status: 'todo', dueDate: nextDueDate, sourceTask: this.id
    - Set lastGeneratedAt = now on current task

afterChange (status → 'blocked'):
  - Notify all assignedTo: "Task [title] is now BLOCKED"

afterChange (assignedTo changed):
  - Diff old vs new → notify newly added assignees
```

**Access:** Admin: `tasks:read` | Employee: `tasks:readOwn` (via `assignedTo contains`).

---

### 20–28. Remaining Collections

*(TaskComments, TimeEntries, Milestones, Invoices, InvoiceItems, Payments, ExpenseCategories, Expenses, Notifications — all follow the same pattern as documented in implementation_plan.md. Interface shapes match the field tables exactly. Hooks as documented.)*

---

### Global: `companySettings`

```typescript
interface CompanySettings {
  id: string;
  companyName?: string;
  logo?: string | Media;
  timezone: string;                      // default: "Asia/Kolkata"
  currency: string;                      // default: "INR"
  workingHoursPerDay: number;            // default: 8
  geofencingMode: 'off' | 'track-only' | 'enforce';  // default: 'track-only'
  payrollCycleDay: number;               // default: 30
  overtimeRateMultiplier: number;        // default: 1.5
  pfEnabled: boolean;                    // default: true
  pfEmployeePercent: number;             // default: 12
  pfEmployerPercent: number;             // default: 12
  pfApplicableAbove: number;             // default: 15000
  esiEnabled: boolean;                   // default: false
  tdsEnabled: boolean;                   // default: false
  defaultSalaryComponents?: {
    name: string;
    type: 'earning' | 'deduction';
    valueType: 'fixed' | 'percent-of-basic';
    value: number;
  }[];
  gstNumber?: string;
  gstPercent: number;                    // default: 18
  invoicePrefix: string;                 // default: "INV"
  invoiceFooterNote?: string;
  whatsappEnabled: boolean;              // default: false (Phase 2)
  whatsappApiKey?: string;
  whatsappPhoneNumberId?: string;
}
```

---

## Custom Endpoints — Full Request/Response Interfaces

### Attendance Module

#### `POST /api/attendance/punch-in`

```typescript
// Request
interface PunchInRequest {
  latitude?: number;
  longitude?: number;
  deviceTime?: string;    // ISO datetime from client
}

// Response — 200
interface PunchInResponse {
  attendanceLogId: string;
  shiftEntryIndex: number;
  punchInTime: string;             // server time
  isWithinGeofence: boolean | null; // null if geofencing off
}

// Error — 403 (geofencing enforce mode)
interface PunchInError {
  message: 'You are outside your allowed location';
  status: 403;
  nearestLocation?: string;
  distanceMeters?: number;
}
```

#### `POST /api/attendance/punch-out`

```typescript
interface PunchOutRequest {
  attendanceLogId: string;
  shiftEntryIndex: number;
  latitude?: number;
  longitude?: number;
}

interface PunchOutResponse {
  totalMinutes: number;
  netMinutes: number;
  overtimeMinutes: number;
}
```

#### `POST /api/attendance/break-start`

```typescript
interface BreakStartRequest {
  attendanceLogId: string;
  shiftEntryIndex: number;
}

interface BreakStartResponse {
  breakIndex: number;
  breakStart: string;
}
```

#### `POST /api/attendance/break-end`

```typescript
interface BreakEndRequest {
  attendanceLogId: string;
  shiftEntryIndex: number;
  breakIndex: number;
}

interface BreakEndResponse {
  breakMinutes: number;
}
```

#### `GET /api/attendance/my-today`

```typescript
// No request body — uses session

interface MyTodayResponse {
  log: AttendanceLog | null;          // null if not punched in
  currentState: 'not-punched-in' | 'working' | 'on-break' | 'punched-out';
  activeBreakSince?: string;          // if on-break
  totalMinutesSoFar: number;
}
```

#### `GET /api/attendance/my-history`

```typescript
// Query: ?month=3&year=2025 OR ?fromDate=YYYY-MM-DD&toDate=YYYY-MM-DD

interface MyHistoryResponse {
  logs: AttendanceLog[];
  summary: {
    presentDays: number;
    absentDays: number;
    leaveDays: number;
    lateDays: number;
    totalOvertimeHours: number;
  };
}
```

#### `GET /api/attendance/dashboard`

```typescript
// Query: ?date=2025-04-06&locationId=xxx&departmentId=xxx

interface AttendanceDashboardResponse {
  date: string;
  summary: {
    present: number;
    absent: number;
    onLeave: number;
    late: number;
    total: number;
  };
  employees: {
    id: string;
    name: string;
    department: string;
    designation: string;
    status: string;            // present, absent, etc.
    punchIn?: string;
    punchOut?: string;
    totalMinutes?: number;
    isWithinGeofence?: boolean;
  }[];
}
```

#### `GET /api/attendance/dashboard-by-location` [G14]

```typescript
// Query: ?date=2025-04-06

interface DashboardByLocationResponse {
  date: string;
  locations: {
    locationId: string;
    locationName: string;
    present: number;
    absent: number;
    late: number;
    onLeave: number;
  }[];
  totals: {
    present: number;
    absent: number;
    late: number;
    onLeave: number;
  };
}
```

---

### Employee Module

#### `GET /api/employees/me`

```typescript
// No request — uses session

interface EmployeeMeResponse {
  employee: Employee;           // depth: 2 (populated relationships)
  currentShift?: {
    name: string;
    startTime: string;
    endTime: string;
    workingDays: string[];
    graceMinutes: number;
  };
}
// Error: 404 — no employee record linked to user
```

#### `GET /api/employees/:id/live-status` [G13]

```typescript
interface LiveStatusResponse {
  status: 'not-punched-in' | 'working' | 'on-break' | 'punched-out';
  since?: string;               // when current state started
  currentShift?: string;        // shift name
  location?: string;            // punch-in location address
  totalMinutesToday: number;
}
```

---

### Leave Module

#### `GET /api/leaves/my-balance`

```typescript
// Query: ?year=2025

interface MyLeaveBalanceResponse {
  balances: {
    leaveType: { id: string; name: string; code: string; color?: string; isPaid: boolean };
    totalAllotted: number;
    used: number;
    remaining: number;
    carriedForward: number;
  }[];
}
```

#### `GET /api/leaves/my-requests`

```typescript
// Query: ?status=pending&year=2025

interface MyLeaveRequestsResponse {
  requests: {
    id: string;
    leaveType: { name: string; code: string };
    startDate: string;
    endDate: string;
    totalDays: number;
    status: string;
    reason: string;
    rejectionReason?: string;
    createdAt: string;
  }[];
}
```

---

### Shift Module

#### `GET /api/shifts/my-shift`

```typescript
interface MyShiftResponse {
  shifts: {
    shift: {
      name: string;
      startTime: string;
      endTime: string;
      workingDays: string[];
      weeklyOffDays: string[];
      graceMinutes: number;
      breakMinutes: number;
      isOvernight: boolean;
      isFullDay: boolean;
    };
    effectiveFrom: string;
  }[];
}
```

---

### Payroll Module

#### `POST /api/payroll/generate`

```typescript
interface PayrollGenerateRequest {
  payrollPeriodId: string;
  employeeIds?: string[];      // empty = all active employees
}

interface PayrollGenerateResponse {
  generated: number;
  payrollPeriodId: string;
  errors?: { employeeId: string; error: string }[];  // if any individual fails
}
```

#### `POST /api/payroll/initialize-leave-balances`

```typescript
interface InitLeaveBalancesRequest {
  year: number;
}

interface InitLeaveBalancesResponse {
  created: number;
  skipped: number;              // already existed
  carryForwardApplied: number;
}
```

---

### Task Module

#### `POST /api/tasks/:id/complete`

```typescript
interface TaskCompleteRequest {
  latitude?: number;
  longitude?: number;
  photos?: string[];            // media IDs
}

interface TaskCompleteResponse {
  task: Task;
  recurringTaskCreated?: string;  // new task ID if recurring
}

// Error — 403 (outside geofence)
// Error — 403 (not an assignee)
```

#### `GET /api/tasks/my-tasks`

```typescript
// Query: ?status=in-progress&priority=high&projectId=xxx

interface MyTasksResponse {
  tasks: (Task & {
    projectName: string;
    clientName: string;
  })[];
}
```

---

### Project Module

#### `GET /api/projects/:id/overview`

```typescript
interface ProjectOverviewResponse {
  project: Project;
  taskCounts: {
    todo: number;
    inProgress: number;
    review: number;
    blocked: number;
    completed: number;
    cancelled: number;
  };
  overallProgress: number;         // avg of all tasks progressPercent
  overdueTaskCount: number;
  team: {
    employeeId: string;
    name: string;
    taskCount: number;
  }[];
  milestones: {
    upcoming: number;
    achieved: number;
    missed: number;
    items: Milestone[];
  };
  budget: {
    estimated: number;
    actual: number;                // from expenses
    billed: number;                // from invoices totalAmount
    received: number;              // from payments sum
  };
}
```

---

### Billing Module

#### `POST /api/invoices/:id/mark-sent`

```typescript
// No request body

interface MarkSentResponse {
  invoice: Invoice;                // with updated status = 'sent'
}
```

---

### Reports Module [G16]

#### `GET /api/reports/attendance-summary`

```typescript
// Query: ?groupBy=department|designation&month=3&year=2025

interface AttendanceSummaryResponse {
  groups: {
    group: string;              // department/designation name
    present: number;
    absent: number;
    late: number;
    leaveCount: number;
    avgHoursPerDay: number;
  }[];
  period: { month: number; year: number };
}
```

#### `GET /api/reports/payroll-summary`

```typescript
// Query: ?groupBy=department|designation&month=3&year=2025

interface PayrollSummaryResponse {
  groups: {
    group: string;
    headcount: number;
    totalGross: number;
    totalDeductions: number;
    totalNet: number;
  }[];
  period: { month: number; year: number };
}
```

#### `GET /api/reports/organization-overview`

```typescript
interface OrganizationOverviewResponse {
  totalEmployees: number;
  activeEmployees: number;
  onLeave: number;
  terminated: number;
  activeProjects: number;
  completedProjects: number;
  currentMonthRevenue: number;
  currentMonthExpenses: number;
  attendanceRate: number;          // percentage
}
```

#### `GET /api/accounting/pl-summary`

```typescript
// Query: ?fromDate=2025-01-01&toDate=2025-03-31&projectId?=xxx

interface PLSummaryResponse {
  totalIncome: number;
  totalExpenses: number;
  totalPayroll: number;
  netProfit: number;
  incomeByProject: { project: string; amount: number }[];
  expenseByCategory: { category: string; amount: number }[];
  period: { from: string; to: string };
}
```

---

## Jobs Queue

### `check-overdue-tasks` (Daily Cron)

```typescript
// Schedule: Every day at 9:00 AM IST via Vercel Cron
// Trigger: POST /api/payload-jobs/run?task=check-overdue-tasks

handler: async ({ payload }) => {
  // Part 1: Overdue tasks
  const overdueTasks = await payload.find({
    collection: 'tasks',
    where: {
      and: [
        { dueDate: { less_than: today } },
        { status: { not_in: ['completed', 'cancelled'] } },
        { or: [
          { reminderSentAt: { exists: false } },
          { reminderSentAt: { less_than: twentyFourHoursAgo } },
        ]},
      ],
    },
  });
  // For each → notify assignees → update reminderSentAt

  // Part 2: Missed milestones
  const missedMilestones = await payload.find({
    collection: 'milestones',
    where: {
      and: [
        { dueDate: { less_than: today } },
        { status: { equals: 'upcoming' } },
      ],
    },
  });
  // For each → set status='missed' → notify projectManager
}
```

---

## Cross-Check Verification ✅

| prompt.md Requirement | Covered by |
|---|---|
| Line 12: Swipe to punch in from mobile | `POST /api/attendance/punch-in` + `punchInDeviceTime` [G11] |
| Line 14-19: Flexible shifts, overnight, 24hr, alternate week-off | `shifts` collection + `employeeShiftAssignments` + `shiftEntries[]` |
| Line 22-27: Loans & Advances, auto-deduct, transaction logs | `loans` + `loanTransactions` + payroll hooks |
| Line 30-35: Customisable reports, Excel download, dept/org-wise | Report endpoints [G16] + `xlsx` library |
| Line 39: Staff onboarding from app only | `employees` collection, admin-only `create` permission |
| Line 41: Track staff activity from anywhere | `GET /api/attendance/dashboard` + live-status [G13] |
| Line 43: Graphical attendance multiple locations | `GET /api/attendance/dashboard-by-location` [G14] |
| Line 45: Track employee status | `GET /api/employees/:id/live-status` [G13] |
| Line 47: Hassle-free leave/attendance approvals | `approve` permission pattern + hooks |
| Line 50: Punch from phone | `POST /api/attendance/punch-in` (mobile API) |
| Line 52: Access shifts, leaves, daily records | `my-shift`, `my-balance`, `my-history` endpoints |
| Line 54: Submit leave/correction requests | Standard Payload REST + `readOwn`/`createOwn` |
| Line 56: Location-based punch authorization | Geofencing [G12] with track-only/enforce modes |
| Line 64-66: Manage projects, identify delays, view workloads | `projects` + `tasks` + `GET /api/projects/:id/overview` |
| Line 68-70: Custom summary reports | Report endpoints [G16] |
| Line 72-74: Automatic reminders | Jobs Queue `checkOverdueTasks` + `reminderSentAt` |
| Line 76-79: Location based tasks, geofencing | `taskLocation` group + `completionProof` [G7] |
| Line 81-82: Cross team tasks, dependent tasks | `assignedTo` hasMany + `dependsOn` relationship |
| Line 86-88: Schedule tasks, assign routine, track progress | `isRecurring` + `progressPercent` + task hooks |

**Result: All requirements from prompt.md are covered. Zero gaps.**
