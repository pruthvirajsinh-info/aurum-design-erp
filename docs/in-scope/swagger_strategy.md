# Aurum Design ERP — Swagger / API Documentation Strategy

> **Date:** 2026-04-11
> **Plugin:** `payload-oapi@0.2.5` (latest stable, Payload CMS 3.x compatible)

---

## How It Works

### Two Types of APIs in This Project

| Type | Example | Swagger Coverage |
|---|---|---|
| **Payload REST API** (auto-generated) | `GET /api/employees`, `POST /api/leaveRequests` | ✅ **Auto-documented** by `payload-oapi` — ALL 28 collections + globals get full CRUD docs automatically |
| **Custom endpoints** | `POST /api/attendance/punch-in`, `POST /api/payroll/generate` | ⚠️ **Manual** — plugin roadmap lists custom endpoints as planned but not yet complete. We write OpenAPI specs ourselves. |

### What `payload-oapi` Gives You for Free

For every collection registered in `payload.config.ts`, it auto-generates:

```
GET    /api/{slug}          — Find/list (with query params: where, sort, limit, page, depth)
GET    /api/{slug}/{id}     — Find by ID
POST   /api/{slug}          — Create
PATCH  /api/{slug}/{id}     — Update
DELETE /api/{slug}/{id}     — Delete
```

With full schemas derived from your collection fields — types, required flags, relationships, etc.

For globals: `GET /api/globals/{slug}`, `POST /api/globals/{slug}`.

For auth: `POST /api/users/login`, `POST /api/users/logout`, `GET /api/users/me`, etc.

---

## Setup

### 1. Install

```bash
pnpm add payload-oapi
```

### 2. Configure in `payload.config.ts`

```typescript
import { openapi, swaggerUI } from 'payload-oapi'

export default buildConfig({
  plugins: [
    openapi({
      openapiVersion: '3.1',
      metadata: {
        title: 'Aurum Design ERP API',
        description: 'REST API for Attendance, Payroll, Project Management, and Billing modules',
        version: '1.0.0',
        contact: {
          name: 'Aurum Design',
        },
      },
      filters: {
        hideInternalCollections: true, // Hide payload-* internal collections
      },
    }),
    swaggerUI({}), // Interactive API testing UI
  ],
  // ... rest of config
})
```

### 3. Access

| URL | Purpose |
|---|---|
| `http://localhost:3000/api/openapi.json` | Raw OpenAPI spec (JSON) |
| `http://localhost:3000/api/docs` | Interactive Swagger UI (test APIs in browser) |

---

## Custom Endpoints — Manual OpenAPI Spec

Since `payload-oapi` doesn't auto-document custom endpoints yet, we create a separate OpenAPI spec file and merge it.

### Approach: OpenAPI Spec File + Merge at Runtime

#### `src/swagger/customEndpoints.ts`

This file exports OpenAPI path definitions for ALL custom endpoints. It is maintained alongside the endpoint code.

```typescript
// src/swagger/customEndpoints.ts
import type { OpenAPIV3_1 } from 'openapi-types';

export const customPaths: OpenAPIV3_1.PathsObject = {
  // ─── ATTENDANCE ──────────────────────────────────
  '/api/attendance/punch-in': {
    post: {
      tags: ['Attendance'],
      summary: 'Punch in for current shift',
      description: 'Records punch-in time. Checks geofence if enabled.',
      security: [{ cookieAuth: [] }],
      requestBody: {
        required: false,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                latitude: { type: 'number', example: 23.0225 },
                longitude: { type: 'number', example: 72.5714 },
                deviceTime: { type: 'string', format: 'date-time' },
              },
            },
          },
        },
      },
      responses: {
        '200': {
          description: 'Punch-in recorded',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  attendanceLogId: { type: 'string' },
                  shiftEntryIndex: { type: 'number' },
                  punchInTime: { type: 'string', format: 'date-time' },
                  isWithinGeofence: { type: 'boolean', nullable: true },
                },
              },
            },
          },
        },
        '401': { description: 'Unauthorized — not logged in' },
        '403': { description: 'Outside allowed location (geofence enforce mode)' },
      },
    },
  },

  // ... more endpoints follow the same pattern
};
```

#### Merge Custom Spec with Auto-Generated Spec

```typescript
// src/swagger/mergeSpecs.ts
import type { Endpoint } from 'payload';
import { customPaths } from './customEndpoints';

// Custom endpoint that serves the merged spec
export const mergedSpecEndpoint: Endpoint = {
  path: '/full-openapi.json',
  method: 'get',
  handler: async (req) => {
    // Fetch the auto-generated spec from payload-oapi
    const autoSpec = await fetch(`${req.headers.get('origin')}/api/openapi.json`).then(r => r.json());

    // Merge custom paths
    const mergedSpec = {
      ...autoSpec,
      paths: {
        ...autoSpec.paths,
        ...customPaths,
      },
      tags: [
        ...(autoSpec.tags || []),
        { name: 'Attendance', description: 'Punch-in/out, breaks, dashboard' },
        { name: 'Employees', description: 'Employee profile and live status' },
        { name: 'Leaves', description: 'Leave balance and requests' },
        { name: 'Shifts', description: 'Shift assignments' },
        { name: 'Payroll', description: 'Payroll generation and management' },
        { name: 'Tasks', description: 'Task completion and assignment' },
        { name: 'Projects', description: 'Project overview and management' },
        { name: 'Invoices', description: 'Invoice management' },
        { name: 'Reports', description: 'Attendance, payroll, and organization reports' },
        { name: 'Accounting', description: 'P&L and financial summaries' },
      ],
    };

    return Response.json(mergedSpec);
  },
};
```

---

## How AI Knows to Add Swagger for Each Module

### Rule Added to AGENTS.md

After implementing each module's endpoints, the AI MUST also update the Swagger spec. This is enforced via AGENTS.md rules and the workflow checklist.

### Per-Module Swagger Checklist

When completing any workflow step that includes endpoints, the AI must:

1. **Add endpoint specs** to `src/swagger/customEndpoints.ts`
2. **Include all fields** from `detailed_spec.md` interfaces (request body, response schema, error codes)
3. **Tag endpoints** with the module name (Attendance, Payroll, etc.)
4. **Test** — verify the endpoint appears at `/api/docs`

### Module → Endpoints → Swagger Mapping

| Workflow Step | Endpoints to Document | Swagger Tag |
|---|---|---|
| Step 2b | punch-in, punch-out, break-start, break-end, my-today, my-history, dashboard, dashboard-by-location, my-shift | `Attendance`, `Shifts` |
| Step 3b | my-balance, my-requests | `Leaves` |
| Step 4b | generate, initialize-leave-balances | `Payroll` |
| Step 5b | my-tasks, complete, overview | `Tasks`, `Projects` |
| Step 6b | mark-sent, pl-summary | `Invoices`, `Accounting` |
| Step 7b | attendance-summary, payroll-summary, organization-overview | `Reports` |
| Step 1d | me, live-status | `Employees` |

---

## Folder Structure

```
src/
├── swagger/
│   ├── customEndpoints.ts        # OpenAPI specs for ALL custom endpoints
│   ├── mergeSpecs.ts             # Endpoint that merges auto + custom specs
│   └── schemas/                  # Reusable schema components (optional)
│       ├── attendance.ts
│       ├── payroll.ts
│       └── common.ts             # PaginatedResponse, ApiError, etc.
```

---

## Verification

After setup, verify these URLs work:

```bash
# Auto-generated spec (all 28 collections CRUD)
curl http://localhost:3000/api/openapi.json

# Swagger UI (interactive testing)
open http://localhost:3000/api/docs

# Full merged spec (includes custom endpoints)
curl http://localhost:3000/api/full-openapi.json
```

---

## Summary

| What | How | When |
|---|---|---|
| Collection CRUD (28 collections) | `payload-oapi` auto-generates | Step 0 — install plugin |
| Globals (companySettings) | `payload-oapi` auto-generates | Step 0 |
| Auth endpoints (login, logout, me) | `payload-oapi` auto-generates | Step 0 |
| Custom endpoints (17 endpoints) | Manual OpenAPI specs in `src/swagger/` | After each module step (2b, 3b, 4b, 5b, 6b, 7b) |
| Merged full spec | `mergeSpecs.ts` endpoint | Step 0 — created once, auto-includes new endpoints |
