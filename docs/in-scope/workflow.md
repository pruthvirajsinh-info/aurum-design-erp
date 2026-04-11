# Aurum Design ERP — Development Workflow

> **Strategy:** Module-wise with layered build order.
> Each module is built in layers: Foundation → Collections → Hooks → Endpoints → Verify.
> Each step is independently testable before moving to the next.

---

## Build Order Overview

```
Step 0: Foundation (RBAC + Config)          ← Everything depends on this
  │
  ├─ Step 1: HR Core (employees, departments, designations, locations)
  │
  ├─ Step 2: Attendance (shifts, logs, corrections)
  │     └── Step 2b: Attendance Endpoints (punch-in/out, breaks, dashboard)
  │
  ├─ Step 3: Leave Management (types, requests, balances)
  │     └── Step 3b: Leave Endpoints (my-balance, my-requests)
  │
  ├─ Step 4: Payroll (periods, records, loans, loan-transactions, holidays)
  │     └── Step 4b: Payroll Endpoints (generate, initialize-leave-balances)
  │
  ├─ Step 5: Projects & Tasks (clients, projects, tasks, comments, time-entries, milestones)
  │     └── Step 5b: Project Endpoints (overview, my-tasks, complete)
  │
  ├─ Step 6: Billing (invoices, items, payments, expenses, categories)
  │     └── Step 6b: Billing Endpoints (mark-sent, P&L summary)
  │
  ├─ Step 7: Cross-Module (notifications, reports, jobs queue)
  │
  └─ Step 8: Polish (seed data, companySettings defaults, final verification)
```

---

## Step 0: Foundation (RBAC + Config)

> This step has zero dependencies — everything else depends on it.

### 0a. Update `const.ts`

- [ ] Add all 28 new collection slugs to `baseCollectionList`
- [ ] Add `customActions` array (`readOwn`, `createOwn`, `updateOwn`, `approve`)
- [ ] Add `ownershipField` mapping object
- [ ] Keep existing `actions` untouched

### 0b. Update `setAccessControl.ts`

- [ ] Extend to return query constraints (objects) for `readOwn` permissions
- [ ] Add `createOwn` / `updateOwn` fallback logic
- [ ] Add `approve` fallback for `update` action
- [ ] Add user → employee ID lookup with `req.context.employeeId` caching

### 0c. Update `setOnInit.ts`

- [ ] Add second loop for `customActions` permission generation
- [ ] Ensure all new collections get both standard + custom permissions seeded

### 0d. Create utility files

- [ ] `src/utils/getEmployeeId.ts` — cached user → employee lookup
- [ ] `src/utils/geoUtils.ts` — geofence check using `geolib`
- [ ] `src/utils/autoCode.ts` — reusable auto-increment code generator

### 0e. Update `payload.config.ts`

- [ ] Add `globals: [CompanySettings]` 
- [ ] Add endpoints array (empty for now, populated as we build them)
- [ ] Add Vercel Blob storage plugin (conditionally enabled in prod)

### 0f. Create `globals/CompanySettings.ts`

- [ ] All fields from implementation_plan.md (company, attendance, payroll, billing, notifications sections)

### ✅ Verification Gate 0
```bash
pnpm dev                    # Server starts without errors
# Check admin panel — companySettings global visible
# Check DB — all permissions seeded (should be 28 × 11 = 308+ permissions)
pnpm run generate:types     # Types generate successfully
tsc --noEmit                # Zero TypeScript errors
```

---

## Step 1: HR Core

> 4 simple collections, 1 complex collection with hooks.

### 1a. Simple collections (no hooks)

- [ ] `Departments.ts`
- [ ] `Designations.ts`
- [ ] `Locations.ts`

### 1b. Complex collection

- [ ] `Employees/index.ts` — all fields from spec
- [ ] `Employees/hooks/beforeChange.ts` — auto-gen employeeCode
- [ ] `Employees/fields/salaryComponents.ts` — reusable array field

### 1c. Register in CollectionList.ts

- [ ] Add all 4 to the collection array
- [ ] Verify `modifyCollection()` applies RBAC correctly

### 1d. Endpoint

- [ ] `endpoints/employees/me.ts` — employee self-profile
- [ ] `endpoints/employees/liveStatus.ts` — placeholder (needs attendance data)

### ✅ Verification Gate 1
```bash
pnpm dev
# Admin panel: create department, designation, location, employee
# Verify: employeeCode auto-generates (ADF-001)
# Verify: RBAC — admin can CRUD, employee user gets 403
# Test: GET /api/employees/me returns logged-in employee's profile
tsc --noEmit
```

---

## Step 2: Attendance

> Depends on: Step 1 (employees, locations)

### 2a. Collections

- [ ] `Shifts.ts` — with isOvernight auto-detect
- [ ] `EmployeeShiftAssignments.ts`
- [ ] `AttendanceLogs/index.ts` — all fields including shiftEntries array
- [ ] `AttendanceLogs/hooks/beforeChange.ts` — compute minutes, overtime, geofence
- [ ] `AttendanceCorrectionRequests/index.ts`
- [ ] `AttendanceCorrectionRequests/hooks/afterChange.ts` — approved → update log + notify

### 2b. Endpoints

- [ ] `endpoints/attendance/punchIn.ts` — with geofence logic
- [ ] `endpoints/attendance/punchOut.ts`
- [ ] `endpoints/attendance/breakStart.ts`
- [ ] `endpoints/attendance/breakEnd.ts`
- [ ] `endpoints/attendance/myToday.ts`
- [ ] `endpoints/attendance/myHistory.ts`
- [ ] `endpoints/attendance/dashboard.ts`
- [ ] `endpoints/attendance/dashboardByLocation.ts`
- [ ] `endpoints/shifts/myShift.ts`

### ✅ Verification Gate 2
```bash
pnpm dev
# Full punch flow: punch-in → break-start → break-end → punch-out
# Verify: netMinutes, totalMinutes, overtimeMinutes computed correctly
# Verify: geofence track-only mode stores isWithinGeofence flag
# Verify: dashboard returns correct counts
# Verify: correction request → approved → log updated
tsc --noEmit
```

---

## Step 3: Leave Management

> Depends on: Step 1 (employees), Step 2 (attendanceLogs for creating on-leave entries)

### 3a. Collections

- [ ] `LeaveTypes.ts`
- [ ] `LeaveBalances.ts`
- [ ] `LeaveRequests/index.ts` — with field-level access (approve pattern)
- [ ] `LeaveRequests/hooks/beforeChange.ts` — compute totalDays, validate balance, cancellation rules
- [ ] `LeaveRequests/hooks/afterChange.ts` — approved → deduct balance + create logs + notify

### 3b. Endpoints

- [ ] `endpoints/leaves/myBalance.ts`
- [ ] `endpoints/leaves/myRequests.ts`

### ✅ Verification Gate 3
```bash
pnpm dev
# Create leave types (CL, SL, PL)
# Initialize leave balances for an employee
# Submit leave request → verify totalDays computed correctly (excludes weekends/holidays)
# Approve leave → verify balance deducted, attendance logs created
# Cancel approved leave → verify balance restored, logs reverted
# Test: employee can only see own leaves (readOwn RBAC)
tsc --noEmit
```

---

## Step 4: Payroll

> Depends on: Step 1 (employees), Step 2 (attendanceLogs), Step 3 (leaveBalances)

### 4a. Collections

- [ ] `PayrollPeriods.ts`
- [ ] `PayrollRecords/index.ts` — with field-level access (approve pattern)
- [ ] `PayrollRecords/hooks/afterChange.ts` — on paid → notify + create loan transactions
- [ ] `Loans.ts`
- [ ] `LoanTransactions/index.ts`
- [ ] `LoanTransactions/hooks/afterChange.ts` — update loan balance
- [ ] `Holidays.ts`

### 4b. Endpoints

- [ ] `endpoints/payroll/generate.ts` — bulk payroll generation with overtime calc
- [ ] `endpoints/payroll/initializeLeaveBalances.ts` — year-start leave setup

### ✅ Verification Gate 4
```bash
pnpm dev
# Create payroll period → generate payroll for employees
# Verify: earnings computed (basic, HRA, overtime)
# Verify: deductions computed (PF, TDS, loan EMI)
# Verify: loan auto-deduction creates loanTransaction
# Verify: loan closes automatically when fully repaid
# Verify: overtime pay = hourlyRate × hours × multiplier
tsc --noEmit
```

---

## Step 5: Projects & Tasks

> Depends on: Step 1 (employees)

### 5a. Collections

- [ ] `Clients.ts`
- [ ] `Projects/index.ts`
- [ ] `Projects/hooks/beforeChange.ts` — auto-gen code, auto-set actualEndDate
- [ ] `Tasks/index.ts` — (skip createdBy field — modifyCollection handles it)
- [ ] `Tasks/hooks/beforeChange.ts` — auto-set completedAt, progressPercent
- [ ] `Tasks/hooks/afterChange.ts` — notify assignees, recurring generation
- [ ] `TaskComments/index.ts`
- [ ] `TaskComments/hooks/afterChange.ts` — notify on new comment
- [ ] `TimeEntries/index.ts`
- [ ] `TimeEntries/hooks/afterChange.ts` — sum loggedHours → update task
- [ ] `Milestones/index.ts`
- [ ] `Milestones/hooks/beforeChange.ts` — auto-set achievedAt

### 5b. Endpoints

- [ ] `endpoints/tasks/myTasks.ts`
- [ ] `endpoints/tasks/complete.ts` — with geofence check
- [ ] `endpoints/projects/overview.ts` — project health dashboard

### ✅ Verification Gate 5
```bash
pnpm dev
# Create client → project → tasks (with sub-tasks, dependent tasks)
# Verify: project code auto-generates (PRJ-001)
# Verify: task assignment notifies assignees
# Verify: task completion triggers recurring generation
# Verify: task completion with geofence validates location
# Verify: project overview returns correct task counts, progress
# Verify: time entries sum into task.loggedHours
tsc --noEmit
```

---

## Step 6: Billing & Accounting

> Depends on: Step 5 (projects, clients)

### 6a. Collections

- [ ] `Invoices/index.ts`
- [ ] `Invoices/hooks/beforeChange.ts` — auto-gen invoiceNumber
- [ ] `InvoiceItems/index.ts`
- [ ] `InvoiceItems/hooks/beforeChange.ts` — compute amount
- [ ] `InvoiceItems/hooks/afterChange.ts` — recompute invoice totals
- [ ] `Payments/index.ts`
- [ ] `Payments/hooks/afterChange.ts` — update invoice paidAmount + status
- [ ] `ExpenseCategories.ts`
- [ ] `Expenses/index.ts`
- [ ] `Expenses/hooks/afterChange.ts` — recompute project budget.actual

### 6b. Endpoints

- [ ] `endpoints/invoices/markSent.ts`
- [ ] `endpoints/reports/plSummary.ts`

### ✅ Verification Gate 6
```bash
pnpm dev
# Create invoice → add items → verify subtotal, tax, total auto-computed
# Record payment → verify paidAmount updated, status changes
# Create expense → verify project budget.actual updated
# Test: P&L summary returns correct totals
tsc --noEmit
```

---

## Step 7: Cross-Module

> Depends on: All above steps

### 7a. Notifications

- [ ] `Notifications.ts`
- [ ] Verify all hooks from Steps 2-6 create notifications correctly
- [ ] Verify employee readOwn access for notifications

### 7b. Report Endpoints

- [ ] `endpoints/reports/attendanceSummary.ts`
- [ ] `endpoints/reports/payrollSummary.ts`
- [ ] `endpoints/reports/organizationOverview.ts`

### 7c. Jobs Queue

- [ ] `jobs/checkOverdueTasks.ts` — overdue tasks + missed milestones
- [ ] Register in `payload.config.ts` jobs config
- [ ] Set up Vercel cron trigger (`vercel.json`)

### 7d. Finalize `endpoints/employees/liveStatus.ts`

- [ ] Now has all attendance data to work with

### ✅ Verification Gate 7
```bash
pnpm dev
# Verify: all notification types create correctly
# Verify: employee sees only own notifications
# Verify: report endpoints return correct grouped data
# Verify: overdue task job sends notifications + updates milestones
tsc --noEmit
```

---

## Step 8: Polish & Seed

### 8a. Seed script

- [ ] Update `scripts/seed.ts` with demo data for all collections
- [ ] Create default roles (Super Admin, HR Manager, Project Manager, Accountant, Employee)
- [ ] Assign correct permissions to each role

### 8b. companySettings defaults

- [ ] Seed initial company settings with sensible defaults

### 8c. Final verification

- [ ] Run full `tsc --noEmit`
- [ ] Test every endpoint with correct and incorrect permissions
- [ ] Test every hook trigger path
- [ ] Verify no infinite loops in hooks (all use `context.skipHooks`)
- [ ] Run `pnpm build` — production build succeeds

### 8d. Deployment prep

- [ ] Add `@payloadcms/storage-vercel-blob` 
- [ ] Set all env vars in Vercel
- [ ] Add `vercel.json` with cron config
- [ ] Deploy and smoke test

---

## Per-Step Workflow (What to Do in Each Step)

```
For each step:
  1. READ: Review the relevant section in detailed_spec.md for exact fields/types
  2. CODE: Create collection files following folder structure from detailed_spec.md
  3. REGISTER: Add to CollectionList.ts → modifyCollection() wraps it
  4. TYPES: Run `pnpm run generate:types` after schema changes
  5. HOOKS: Create hook files, always passing `req` and using `context` flags
  6. ENDPOINTS: Create endpoint files, always checking permissions via setAccessControl()
  7. VERIFY: Run verification gate (tsc + manual test)
  8. COMMIT: One git commit per step for traceability
```

---

## Dependency Graph (Can't Build B Until A is Done)

```mermaid
graph TD
    S0[Step 0: Foundation] --> S1[Step 1: HR Core]
    S0 --> S2[Step 2: Attendance]
    S0 --> S5[Step 5: Projects]
    S1 --> S2
    S1 --> S3[Step 3: Leaves]
    S1 --> S4[Step 4: Payroll]
    S1 --> S5
    S2 --> S3
    S2 --> S4
    S5 --> S6[Step 6: Billing]
    S3 --> S7[Step 7: Cross-Module]
    S4 --> S7
    S5 --> S7
    S6 --> S7
    S7 --> S8[Step 8: Polish]
```
