# Aurum Design ERP — Libraries & Dependencies

> **Date:** 2026-04-11
> **Environment:** Payload CMS 3.81.0 | Next.js 16.2.1 | Node ≥20.9.0 | ESM project | pnpm

---

## Already Installed ✅

| Package | Version | Used For |
|---|---|---|
| `payload` | `3.81.0` | Core CMS — collections, hooks, access, Jobs Queue, REST API |
| `@payloadcms/next` | `3.81.0` | Next.js integration |
| `@payloadcms/richtext-lexical` | `3.81.0` | Rich text fields (tasks, projects, comments) |
| `@payloadcms/ui` | `3.81.0` | Admin panel UI (PermissionsTable component) |
| `@payloadcms/db-postgres` | `3.81.0` | Neon PostgreSQL adapter |
| `next` | `16.2.1` | Framework — custom endpoints run inside Next.js |
| `sharp` | `0.34.2` | Image processing for media uploads |
| `graphql` | `^16.8.1` | GraphQL API (auto-enabled by Payload) |
| `react` / `react-dom` | `19.2.4` | Admin panel components |
| `cross-env` | `^7.0.3` | Cross-platform env vars for scripts |
| `dotenv` | `16.4.7` | Environment variable loading |

---

## New Dependencies — Required 🆕

### 1. `date-fns@4.1.0` — Date/Time Calculations

**Latest stable.** ESM native, tree-shakeable, zero config.

> Payload CMS internally uses `date-fns` formatting tokens — same ecosystem = zero conflicts.

| Use Case | Where Used |
|---|---|
| Compute `totalDays` for leave requests (exclude weekends/holidays) | `LeaveRequests/hooks/beforeChange.ts` |
| Calculate `netMinutes`, `breakMinutes` from punch timestamps | `AttendanceLogs/hooks/beforeChange.ts` |
| Check `dueDate < today` for overdue tasks | `jobs/checkOverdueTasks.ts` |
| Date range iteration (create attendance logs for leave dates) | `LeaveRequests/hooks/afterChange.ts` |
| `startDate > today` check for leave cancellation [G15] | `LeaveRequests/hooks/beforeChange.ts` |
| Recurring task next-date calculation (addDays/addWeeks/addMonths) | `Tasks/hooks/afterChange.ts` |
| Working days count for payroll | `endpoints/payroll/generate.ts` |
| Date formatting for notifications | All notification hooks |

**Key functions used:**
```typescript
import {
  differenceInMinutes,
  eachDayOfInterval,
  isWeekend,
  addDays,
  addWeeks,
  addMonths,
  isBefore,
  isAfter,
  startOfDay,
  format,
} from 'date-fns';
```

---

### 2. `geolib@3.3.14` — Geofence Distance Calculation

**Latest stable.** Zero dependencies, TypeScript native, 11KB.

| Use Case | Where Used |
|---|---|
| Check if punch-in GPS is within `radiusMeters` of `allowedLocations` | `utils/geoUtils.ts` → used by punch-in endpoint |
| Check if task completion GPS is within `taskLocation.radiusMeters` | `endpoints/tasks/complete.ts` |
| Calculate distance from nearest allowed location (for error messages) | `endpoints/attendance/punchIn.ts` |

**Key functions used:**
```typescript
import { isPointWithinRadius, getDistance } from 'geolib';

// Geofence check — is employee within allowed radius?
const isInside = isPointWithinRadius(
  { latitude: punchLat, longitude: punchLng },     // employee GPS
  { latitude: locationLat, longitude: locationLng }, // location center
  radiusMeters                                       // 100m default
);

// Distance for error message
const distanceMeters = getDistance(
  { latitude: punchLat, longitude: punchLng },
  { latitude: locationLat, longitude: locationLng }
);
```

> **Why not write our own?** Haversine formula has edge cases (antimeridian, poles, floating point). geolib handles them all and is tiny.

---

### 3. `xlsx@0.18.5` — Excel Export for Reports

**Latest stable on npm.** ESM supported via `xlsx/xlsx.mjs`.

> **Primarily frontend usage** — backend returns JSON from report endpoints, frontend converts to Excel.

| Use Case | Where Used |
|---|---|
| Download attendance reports as Excel | Frontend report pages |
| Download payroll summary as Excel | Frontend report pages |
| Download P&L reports as Excel | Frontend report pages |
| Employee-wise / dept-wise report export | Frontend report pages |

**ESM Import:**
```typescript
import * as XLSX from 'xlsx/xlsx.mjs';

// Convert JSON to Excel file
const worksheet = XLSX.utils.json_to_sheet(reportData);
const workbook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(workbook, worksheet, 'Attendance');
XLSX.writeFile(workbook, 'attendance-report.xlsx');
```

> **Install timing:** Can defer until frontend report pages are built. Adding now locks the version.

---

### 4. `payload-oapi@0.2.5` — Swagger / OpenAPI Documentation

**Latest stable.** Payload CMS 3.x compatible. Auto-generates OpenAPI specs from collections.

| Use Case | Where Used |
|---|---|
| Auto-document all 28 collection CRUD endpoints | `payload.config.ts` plugin |
| Auto-document globals (companySettings) | `payload.config.ts` plugin |
| Auto-document auth endpoints (login, logout, me) | `payload.config.ts` plugin |
| Interactive Swagger UI for API testing | `/api/docs` route |
| Raw OpenAPI spec for frontend SDK generation | `/api/openapi.json` |

**Configuration:**
```typescript
// payload.config.ts
import { openapi, swaggerUI } from 'payload-oapi'

plugins: [
  openapi({
    openapiVersion: '3.1',
    metadata: {
      title: 'Aurum Design ERP API',
      description: 'REST API for Attendance, Payroll, Project Management, and Billing',
      version: '1.0.0',
    },
    filters: { hideInternalCollections: true },
  }),
  swaggerUI({}),
]
```

> **Note:** Custom endpoints (punch-in, payroll generate, etc.) are documented manually in `src/swagger/customEndpoints.ts`. See `docs/in-scope/swagger_strategy.md` for details.

---

### 5. `@payloadcms/storage-vercel-blob@3.81.0` — Production File Storage

**Must match Payload version.** Official Payload plugin.

| Use Case | Where Used |
|---|---|
| Store employee avatars in production | `employees.avatar` upload |
| Store task attachments, completion proof photos | `tasks.attachments`, `completionProof.photos` |
| Store leave request attachments (medical certs) | `leaveRequests.attachments` |
| Store expense receipts | `expenses.receipt` |
| Store invoice attachments | `invoices.attachments` |
| Store project floor plans, moodboards | `projects.attachments` |

**Configuration:**
```typescript
// payload.config.ts
import { vercelBlobStorage } from '@payloadcms/storage-vercel-blob'

plugins: [
  vercelBlobStorage({
    enabled: true,
    collections: { media: true },
    token: process.env.BLOB_READ_WRITE_TOKEN,
  }),
]
```

**Requirements:**
- Add `BLOB_READ_WRITE_TOKEN` env var (auto-provided by Vercel when you add Blob storage)
- File size limit: 4.5MB server-side (Vercel limit). For larger files, enable `clientUploads: true`

> **Install timing:** Only needed for production deployment. Dev uses local filesystem (`/media`). Install when deploying to Vercel.

---

## Install Commands

```bash
# Phase 1 — Backend development (install now)
pnpm add date-fns@4.1.0 geolib@3.3.14 payload-oapi@0.2.5

# Phase 2 — Frontend reports (install when building report UI)
pnpm add xlsx@0.18.5

# Phase 3 — Production deployment (install when deploying to Vercel)
pnpm add @payloadcms/storage-vercel-blob@3.81.0
```

---

## Libraries NOT Needed ❌

| Library | Why Not Needed |
|---|---|
| `cron-parser` / `node-cron` | **Payload Jobs Queue** handles scheduled jobs natively. Vercel Cron triggers via HTTP POST. |
| `bcrypt` / `argon2` | Payload auth handles password hashing internally. |
| `jsonwebtoken` | Payload handles JWT generation/verification internally. |
| `nodemailer` | Plan uses **in-app notifications only**. Email/WhatsApp deferred to Phase 2. |
| `axios` / `node-fetch` | All server-side operations use **Payload Local API** (direct DB, no HTTP overhead). |
| `zod` / `joi` | Payload field-level `validate` property handles all validation. No external schema lib needed. |
| `@payloadcms/plugin-seo` | This is an ERP admin panel, not a public-facing SEO website. No SEO plugin needed. |
| `@payloadcms/plugin-import-export` | Only supports CSV/JSON, not Excel. We use `xlsx` directly for richer control over formats. |
| `slugify` | No public URLs/slugs in this ERP. We use auto-increment codes (ADF-001, PRJ-001, INV-001). |
| `uuid` | Payload + PostgreSQL auto-generate record IDs. No manual UUID generation needed. |
| `mongoose` | Using PostgreSQL via `@payloadcms/db-postgres`, not MongoDB. |
| `passport` | Payload has built-in auth with JWT, sessions, and role support. No external auth lib needed. |
| `multer` | Payload handles file uploads natively via the `Upload` field type + storage adapters. |
| `cors` | Payload config has built-in CORS configuration (`cors` property in `buildConfig`). |

---

## Dependency Summary

| Category | Count | Packages |
|---|---|---|
| Already installed | 11 | payload, next, react, sharp, etc. |
| Add now (backend) | 3 | `date-fns`, `geolib`, `payload-oapi` |
| Add later (frontend) | 1 | `xlsx` |
| Add later (deployment) | 1 | `@payloadcms/storage-vercel-blob` |
| **Total new** | **5** | |
| NOT needed | 13 | All handled by Payload CMS built-ins |

> **Design principle:** Keep the dependency tree minimal. Payload CMS v3 handles auth, REST/GraphQL API, Jobs Queue, access control, file uploads, and admin UI out of the box. Only add external libs for genuinely missing capabilities (geo math, date math, Excel format, API docs).
