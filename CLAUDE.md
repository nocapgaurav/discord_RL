# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Communication Style — Live Thinking (STRICTLY ENFORCED, MOST IMPORTANT)

**The user must always SEE what you're thinking and what background work is doing — never wait minutes with no idea what's happening.** Narrate one line before every tool block; never leave silent gaps >30 s.

### Live thinking — externalize your reasoning as it happens

- **Don't accumulate analysis silently before acting.** As soon as you form a working hypothesis, say it out loud in chat. Don't wait until the final summary.
- **Narrate direction changes.** "Confirmed the bug — now writing the fix." "Hit a type error — root cause is X, adjusting."
- **If you're about to descend into a long read or multi-step analysis, say what you're looking for first.** Then the long read isn't a black box.
- **Surface findings as you discover them, not at the end.** The user can interrupt or redirect mid-investigation.

### Live background progress — never let a long-running process be a black box

- **Every long-running bash** (dev servers, builds, migrations, log tails): pair with `Monitor` filtering for meaningful events.
- **Every backgrounded sub-agent** (`Agent(run_in_background: true)`): pair with `Monitor` pointed at `.claude/scripts/agent-progress-monitor.sh <output-file>`. Spawning a bg agent without a Monitor is a protocol violation.
- **Multiple concurrent bg processes** still emit the per-turn `## In-flight` block (per *Long-Running Processes* rules).

This rule supersedes the "match responses to the task" / "end-of-turn summary" guidance below for the duration of the work — those apply to the FINAL summary; live thinking + bg-progress streaming applies during the work.

## Project Overview
**Goal:** Build a pixel-perfect, full-stack 1:1 clone of **Discord** (https://discord.com) — the chat / voice / community app (servers, channels, DMs, members, messages, presence, persistent app chrome).
**Packaging:** The output is built into an **ECR image used by external AI-training workers** — one worker provisions an instance and is the only consumer of that instance, but the image itself is the deliverable shipped at scale.
**Standard:** The output must be indistinguishable from the reference in look and behavior. This is a stateful realtime-feeling app (server list, channel list, message stream, member list, persistent app chrome) — plan components, state, and routing accordingly.

## Reusable Components Library (STRICTLY ENFORCED)

There is a shared library of reusable RL components, hooks, utilities, and patterns:

**Repo:** https://github.com/superover-googly/rl_components

### Do NOT clone the whole repo into the project

Only bring in the specific components / hooks / utils you actually need — never dump the entire repo into this project.

To browse what's available, either:

- **Read it on GitHub** directly (no local copy needed), or
- **Clone to a scratch dir outside the project** for grep-ability, e.g.:
  ```bash
  # somewhere OUTSIDE this project (e.g. in root dir of this project)
  git clone https://github.com/superover-googly/rl_components.git
  ```
  In case already rl_components exists take latest pull of the repo.

If anything does end up at `./rl_components/` inside the project, `.gitignore` will keep it out of commits — but the expected state is that this folder doesn't exist here at all. **Only individual files you've copied in belong in the repo.**

### Before building ANYTHING — check `rl_components` first

This is non-negotiable. It applies to **anything** that could plausibly already exist there, including but not limited to:

- UI components (tables, dropdowns, modals, forms, cards, toasts, etc.)
- Charts and graphs (line, bar, pie, gauges, heatmaps, custom viz)
- Shapes, icons, SVG primitives, diagrams
- Formulas / math helpers / numerical or statistical functions
- Hooks, utilities, formatters, validators, schemas
- Animation, layout, styling primitives
- Any pattern, snippet, or asset that could be reused

Whenever you are about to create any of the above — or anything else that smells reusable — you MUST:

1. **Search `rl_components` first** (on GitHub or in the workspace i.e parent of this project directory) for anything that already solves the problem — by name, by shape, by behavior.
2. **If a usable match exists:** copy _just that file (and its direct deps)_ into the project's `components/` (or appropriate folder) and customize it to fit this env's needs. Do not re-implement from scratch.
3. **If a near-match exists:** copy and adapt it — rename, restyle, extend props as needed. Mention to the user which `rl_components` source file you started from.
4. **Only write fresh code locally** if nothing reusable applies. When you do, mention to the user whether it's a candidate to upstream into `rl_components` later.

This rule overrides the general "Component Reusability" guidance below — `rl_components` is the **first place to look**, before the local `components/` folder.
DO NOT CHANGE anything in the `rl_components` rather copy in current project and then do changes in the copied version

## RL Deployment Context (read-this-first for every subagent)

Every rule, agent, and gate below is calibrated to this context:

- **Single user per instance, no concurrency.** No auth flow (`current_user_id` = 1 via `app/config.py`). No multi-tenant data isolation, no optimistic locking, no race-condition handling — impossible by construction.
- **Real data volume.** DB can grow to ~5 GB. Tables that scale with diagram complexity (`shape`, `shape_data_item`, `connector`, `comment`, `page`) hold many thousands of rows. Bounded catalog tables (`template`, `stencil`, `stencil_master`, `user`) stay small.
- **Performance target: <300 ms on a fully-seeded DB.** Perf optimization IS in scope — N+1, eager loading, indexes on growing tables matter. But don't paginate a 30-row catalog or cache a once-per-session list.
- **No production-deploy paranoia.** Each image is built fresh; old schemas don't need to coexist with new. No backfill-during-traffic concern, no zero-downtime upgrades, no backwards-compatibility shims.
- **No multi-developer coordination.** Single dev, fast iteration. Anti-complexity rules (reuse-first, no duplicate tables, docs current, no over-abstraction) earn their cost — they prevent future drag, not theoretical team conflicts.
- **Grader-visible.** An external grader parses `/openapi.json` and exercises endpoints. OpenAPI documentation rules (per-field `description`, `examples`, `responses={...}`) are non-negotiable.

## Discord Domain Notes
> _Placeholder — fill in as the build progresses. Source of truth is **Discord for the web** at https://discord.com (web client, not the desktop Electron build). All UX decisions should default to the web variant unless a reference capture says otherwise._
>
> _Capture the following as they get nailed down:_
> - _Primary surfaces (route paths + what each page contains): server browser, channel view, DM view, friends list, member list, user settings, etc._
> - _Domain conventions (server / channel / message / member / role models — names, relationships, key fields)._
> - _Brand tokens (Discord blurple, dark surface colors, mention highlight, online/idle/dnd dot colors)._
> - _URL / host references for the reference app; what real API surfaces we are NOT calling._

## Tech Stack
### Frontend (FE)
- **Framework:** Next.js (App Router)
- **Styling:** CSS Modules (`.module.css` per component, pixel-exact values); shared design tokens live as CSS custom properties on `:root` in [`frontend/app/globals.css`](frontend/app/globals.css)
- **Language:** TypeScript
- **Server State:** SWR (GET) + `mutationFetcher` (POST/PUT/DELETE) from `lib/fetcher.ts`
- **Package Manager:** pnpm
- **Icons:** SVG components in `components/icons/index.tsx` (grouped sub-files re-exported via `index.tsx`)
- **Fonts:** Segoe UI Web stack via Google Material Fonts fallback chain — local-first, no third-party CDNs at runtime

### Backend (BE)
- **Language:** Python 3.13+
- **Framework:** FastAPI
- **Database:** SQLite (async via aiosqlite)
- **ORM:** SQLAlchemy
- **Migrations:** Alembic
- **Package Manager:** uv

### Project Structure
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full frontend and backend directory structures.

**Key rule:** `app/[route]/page.tsx` must be a **thin wrapper** that imports and renders a view component. All real composition (layout choices, data orchestration, feature wiring) lives in dedicated view components, never in `app/`.

## Architecture & API Protocol
**Crucial Rule:** We are reverse-engineering APIs as is.
1.  **Network Mirroring:** When provided with a reference network call (Request/Response), reproduce the **path**, **request body**, and **response structure** exactly 1:1.
2.  **Namespace Exception:** The *only* allowed deviation is the URL prefix. All backend routes must be prefixed with `/api`.
    * *Example:* `http://localhost:8000/api/v1/endpoint`
3.  **Data Consistency:** Ensure SQLAlchemy models match the structure of the API responses exactly.

### Discord API Reference (consult BEFORE building any endpoint)

The official Discord REST docs are the source of truth for how each endpoint *behaves* — not just its shape. **Whenever you create or modify a backend endpoint, first read the matching section of the official docs** to understand the intended semantics, then implement to match (adapted to this single-user, no-auth instance).

- **API root / conventions:** <https://discord.com/developers/docs/intro>
- **Reference (errors, rate limits, snowflakes, ISO-8601, nullable/optional field conventions):** <https://discord.com/developers/docs/reference>
- **Per-resource endpoints** (the request/response shape + behavior for each entity): <https://discord.com/developers/docs/resources/{resource}> — e.g. `.../resources/guild`, `.../resources/channel`, `.../resources/message`, `.../resources/user`, `.../resources/emoji`, `.../resources/invite`, `.../resources/guild-scheduled-event`, `.../resources/poll`.
- **Topics** (cross-cutting behavior): `.../topics/permissions`, `.../topics/gateway-events`, `.../topics/opcodes-and-status-codes`.

Use `WebFetch` on the relevant page. From the docs, extract and apply:

- **Functionality / semantics** — what the endpoint actually does, ordering, side effects (e.g. creating a guild seeds default channels; deleting a channel cascades), and which fields are computed vs. client-supplied.
- **Validation & limits** — field length/value bounds (name 2–100, topic ≤ 1024, message ≤ 2000/4000, bitrate ranges, `limit` 1–100/1–1000, etc.), allowed enum values, and required-vs-optional/nullable distinctions. Encode these as Pydantic `Field(...)` constraints + `Query(...)` bounds.
- **Error / edge cases** — what should return **400 / 403 / 404 / 409 / 422 / 429** and when (missing parent, duplicate, name conflict, exceeding a cap, bad cursor). Document each in the endpoint's `responses={...}` with `ErrorResponse`.
- **Pagination** — cursor style (`before` / `after` / `around`), max page size, default ordering.

**Adapt, don't copy blindly:** this is a **single-user, no-auth** instance (see *RL Deployment Context*). Skip auth-token / permission-scope / multi-tenant / rate-limit-429 machinery that can't occur here, but DO keep the data-shape, validation bounds, ordering, and the structural error cases (404 on missing, 409 on conflict, 422 on invalid body). When the official behavior and a provided reference network capture disagree, the **capture wins** (Network Mirroring rule above).

## Routing model — Next.js App Router
The frontend uses Next.js App Router with one route folder per Discord surface (no hash routing). Route paths mirror the Discord for the web shape. The persistent app chrome (server rail, channel list, top bar) lives in `app/layout.tsx` so it's stable across routes.

- **Do** add a route folder under `frontend/app/<slug>/page.tsx` for any new Discord page. The page file is a **thin wrapper** that imports and renders the matching `views/<Name>View/` component.
- **Do** use `next/link`'s `Link` and `next/navigation`'s `useRouter` for in-app navigation.
- **Do** preserve slug casing — `app/templates/page.tsx` resolves to `/templates`, not `/Templates`. App Router is case-sensitive.
- The full slug ↔ name table and "Adding a new view" checklist live in [`docs/FRONTEND_STRUCTURE.md`](docs/FRONTEND_STRUCTURE.md).

## Current user
There is no auth flow. The signed-in user is the row in the `user` table whose primary key matches `settings.current_user_id` (default `1`, override via `RL_ENV_CURRENT_USER_ID` or `app.config`). Backend code reads it from `app/config.py`. The frontend treats whichever user that resolves to as the header avatar / file owner / comment author; the eventual `/api/users/me` endpoint just returns that row.

## Development Guidelines

### 1. Documentation (STRICTLY ENFORCED)
- **After every change**, update relevant documentation if the change affects architecture, APIs, directory structure, or conventions.
- **Do NOT store** frequently-changing structures (directory trees, model lists, route lists) directly in this file. Keep them in dedicated docs under `docs/` and reference them here.
- **CLAUDE.md** contains rules, conventions, and patterns. **docs/** contains current state that changes with the code.

**Doc ownership map — when you change X, update the matching doc *in the same change*:**

| Change | Doc to update |
|---|---|
| Add / rename / remove a SQLAlchemy model or column | [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md) |
| Add / rename / remove a router, service, or backend module | [`docs/BACKEND_STRUCTURE.md`](docs/BACKEND_STRUCTURE.md) (and `docs/API.md` if it exposes routes) |
| Add / rename / remove a frontend view, page, layout component, hook, or fetch utility | [`docs/FRONTEND_STRUCTURE.md`](docs/FRONTEND_STRUCTURE.md) |
| Add / rename / remove a top-level directory or change the project tree | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| Implement or modify an HTTP endpoint | [`docs/API.md`](docs/API.md) — full request/response shape |
| Add / rename / extend a shared atom in `frontend/components/common/` (including new prop variants) | [`docs/COMMON_COMPONENTS.md`](docs/COMMON_COMPONENTS.md) |
| Add / rename / extend a SQLAlchemy model that other features could reuse (including new discriminator values like a new `task_pane_type` or a new `kind` on `shape`) | [`docs/SCHEMA_REUSE.md`](docs/SCHEMA_REUSE.md) |
| Add / change a permission, role behavior, channel-overwrite rule, enforcement guard, or UI gating rule | [`docs/PERMISSIONS.md`](docs/PERMISSIONS.md) |

Doc updates are **not optional and not deferred**. A change that touches the schema but skips `DATABASE_SCHEMA.md` is incomplete. A change that adds a router but skips `BACKEND_STRUCTURE.md` is incomplete. Treat these the same as forgetting to write tests.

### 2. Visual Fidelity & Screenshots
- **Screenshot Analysis:** When a screenshot is provided, first analyze it to identify the best structural approach for pixel-perfect implementation.
- **Component Reusability:** Actively identify repeating UI patterns (e.g., `RibbonButton`, `RibbonGroup`, `StencilAccordion`, `ShapeCard`, `FileCard`, `PageTab`). Abstract generic atoms into `components/common/` and feature-aware pieces into feature folders (`components/canvas/`, `components/ribbon/`) immediately rather than duplicating code.
- **CSS Modules:** Each component gets its own `.module.css` next to the `.tsx`. Pixel-exact values are expected (`width: 268px`, `height: 54px`, `font-size: 13px`) and required to match the reference exactly. Reference shared tokens via `var(--shell-bg)`, `var(--ink-primary)`, `var(--accent-blue)`, etc. (defined in `globals.css`).
- Use Valid Cursor States where necessary (crosshair when drawing, grab/grabbing when panning, move when dragging a shape, ew-resize / ns-resize / nwse-resize on selection handles).
- Use Google Material Fonts for accurate fonts when Segoe UI Web is not available — the local Segoe UI fallback chain stays primary; no external font CDN should be in the runtime request graph.

### 3. Styling Conventions (STRICTLY ENFORCED)
- **CSS Modules only** — every component has a sibling `.module.css` file for scoped styles. Import as `import styles from './Component.module.css'` and use `className={styles.foo}`. Pixel-exact values are expected and required — match pixel/spacing/color values verbatim.
- **Shared tokens via CSS custom properties.** Color / font tokens are defined on `:root` in [`frontend/app/globals.css`](frontend/app/globals.css) (`--shell-bg`, `--shell-surface`, `--ink-primary`, `--ink-secondary`, `--accent-blue`, `--font-sans`, …). Reference them in `.module.css` files as `var(--shell-bg)`. Never hardcode the underlying hex twice — extend the token block.
- **Pixel-exact dimensions** are expected and encouraged — ribbon tab height, shapes-pane width, page tab strip, status bar all have specific sizes; reproduce them verbatim in CSS (`width: 268px`, `padding: 20px 22px`).
- **No inline styles** unless dynamically computed (canvas zoom transform, shape position during drag, selection-box geometry).
- **No utility-class frameworks** — no Tailwind, no UnoCSS, no Styled-System. All styling through CSS Modules.
- **No external font CDNs** — all fonts loaded locally; Google Material Fonts is fine as a *bundled* fallback, not a runtime CDN.

### 4. Frontend Data Fetching (STRICTLY ENFORCED)
- **SWR** for all GET requests — use `fetcher` from `lib/fetcher.ts`
- **mutationFetcher** for POST/PUT/PATCH/DELETE — use `mutationFetcher` from `lib/fetcher.ts`
- **Endpoint constants** — define URL templates in `frontend/api/endpoints.ts`, one object per domain (`DIAGRAM_ENDPOINTS`, `PAGE_ENDPOINTS`, `SHAPE_ENDPOINTS`, `CONNECTOR_ENDPOINTS`, `STENCIL_ENDPOINTS`, `TEMPLATE_ENDPOINTS`, `COMMENT_ENDPOINTS`)
- **Revalidation** — call `mutate()` after mutations to refresh SWR caches
- **No direct fetch()** in components — always go through fetcher/mutationFetcher
- API rewrites are already configured — all calls to `/api` forward to backend automatically. **Do NOT** try to re-engineer the rewrite setup.

### 5. Frontend Icon & Asset Convention
- **All icons** must be React components living under `components/icons/`
- **Default:** export from `components/icons/index.tsx`
- **Grouping allowed:** a related set of icons may live in its own file (e.g. `components/icons/ribbon.tsx`, `components/icons/shapes.tsx`, `components/icons/file-menu.tsx`) and re-export through `index.tsx`

**Asset organisation (strictly enforced — never reference an external CDN URL at runtime):**

| Asset kind | Where it lives | How it's referenced |
|---|---|---|
| Inline SVG icon (ribbon / toolbar / menu) | `components/icons/<group>.tsx` as a React component | `import { ChevronDownIcon } from "@/components/icons"` |
| Stencil master shape SVG (placed on canvas) | `public/svg/stencils/<stencil>/<master>.svg` or the model's `svg_path` field | inline `<path d={…}/>` for primitives, `<Image>` (from `next/image`) for raster-style masters |
| Brand / standalone SVG (Discord logo, app pictogram) | `public/svg/<subdir>/<name>.svg` | `<Image src="/svg/discord-logo.svg" alt="Discord" width={64} height={64} />` |
| Raster image (template thumbnail, sample-diagram preview) | `public/images/<surface>/<name>.<ext>` | `<Image src="/images/templates/basic-flowchart.png" alt="Basic Flowchart" width={77} height={77} />` |
| **Runtime user upload** (avatar, banner, guild icon, emoji, sticker, message attachment) | **NEVER** a committed dir. Image uploads → `frontend/public/uploads/<kind>/` (served at `/uploads/<kind>/…`, git-ignored via `frontend/.gitignore`). Attachment-style uploads → `backend/uploads/` (served at `/api/media/…`, git-ignored via root `.gitignore`). | `<Image src={row.avatar_url /* "/uploads/avatars/…" */} …>` |

> **Committed assets vs. runtime uploads are STRICTLY separated.** Seed/static assets live in committed dirs (`public/images`, `public/svg`, `public/stickers`, `public/sounds`); anything a user uploads at runtime goes to a git-ignored upload root (`frontend/public/uploads/` or `backend/uploads/`) and is **never** written into a committed asset dir. Any new backend endpoint that persists a user-supplied file MUST follow this. Full convention + rationale: [`docs/API.md` → "File-storage convention"](docs/API.md).

To bring in a new third-party asset, add the URL to `frontend/scripts/assets.json` and run `pnpm assets`. The downloader is idempotent — safe to re-run. Build-time and runtime traffic should never reach `discord.com`, `cdn.discordapp.com`, `media.discordapp.net`, `fonts.googleapis.com`, or any other third-party host.
- **No inline SVGs** in component files — extract to the icons folder (exception: stencil master `svg_path` content rendered inside `<ShapeRenderer />`).
- **Naming:** `IconName` (PascalCase), e.g., `ChevronDownIcon`, `RibbonHomeIcon`, `ConnectorRightAngleIcon`.

#### `next/image` is mandatory — no raw `<img>` (STRICTLY ENFORCED)

- **Always use `Image` from `next/image`** for every raster (PNG/JPG/WebP) and for SVGs referenced via `src=` (i.e. anything *not* inlined as a React component). The component handles lazy loading, responsive sizing, format negotiation, and — critically — keeps the build lint-clean.
- **NEVER write a raw `<img>` tag in a `.tsx` file.** The `@next/next/no-img-element` rule fires on raw `<img>` and was previously suppressed with `// eslint-disable-next-line @next/next/no-img-element`. Per the eslint-disable ban in section 7, that suppression is not allowed. Replace the `<img>` with `<Image>` instead of disabling the lint.
- **Required props:** `src`, `alt`, plus either fixed `width` + `height` (when the rendered size is known) or `fill` (when the image stretches to fill a `position: relative` parent — pair with `object-fit` in the parent's CSS Module class).
- **Local paths only** — `next.config.mjs` `images.remotePatterns` is unconfigured by design (the config is frozen per CLAUDE.md). Every asset lives under `public/images/` or `public/svg/` after `pnpm assets`.
- **Existing exception list:** none. If you find a raw `<img>` in the tree, replace it.

```tsx
// ✅ Correct
import Image from "next/image";

<Image
  src="/images/templates/flowchart.png"
  alt="Flowchart template"
  width={77}
  height={77}
/>

// ❌ Wrong — lint suppression banned
// eslint-disable-next-line @next/next/no-img-element
<img src="/images/templates/flowchart.png" alt="…" />
```

### 6. Backend Engineering
- **Docs First:** Before writing a new/changed endpoint, read the matching [Discord API Reference](https://discord.com/developers/docs/reference) section (see *Architecture & API Protocol > Discord API Reference*) and mirror its semantics, validation bounds, pagination, and error cases — adapted to this single-user, no-auth instance.
- **Schema First:** Define Pydantic schemas (Request/Response) *before* writing logic to ensure adherence to the reference JSON.
- **FastAPI:** Use `APIRouter` to organize endpoints logically, ensuring the final exposed paths match the `/api` requirement.
- To get the current user's id use the `current_user_id` in `config.py` file

#### OpenAPI/Swagger Documentation (STRICTLY ENFORCED)
Every backend endpoint and schema must be comprehensively documented for Swagger/ReDoc. Follow these rules:

**App-level (in `main.py`):**
- Define `OPENAPI_TAGS` list with `name` and `description` for every router group
- Pass `openapi_tags=OPENAPI_TAGS` to the `FastAPI()` constructor
- Include a rich markdown `description` for the app

**Endpoint-level (in every router):**
- Every `@router.get/post/put/delete` must include:
  - `summary` — short action-oriented title (e.g., "List diagrams", "Create shape")
  - `description` — detailed markdown with **Business Context**, **Filtering/Sorting**, and **Side Effects** sections
  - `response_description` — describes what is returned
  - `responses={...}` — document all HTTP status codes (200, 201, 400, 404, 409, etc.) with descriptions and error models

**Schema-level (in every Pydantic model):**
- Every field must use `Field(...)` with:
  - `description` — explains purpose and usage
  - `examples` — concrete realistic values (e.g., `examples=["Process", "Decision"]`)
  - Validation constraints where applicable (`min_length`, `max_length`, `ge`, `le`)
- Schema classes must have docstrings explaining their purpose

**Query parameter-level:**
- Every `Query(...)` parameter must include `description` explaining purpose, valid values, and default behavior
- Tri-state booleans must explain what `true`, `false`, and omission each mean

### 7. Code Quality & Style

#### File Size & Refactoring Policy (STRICTLY ENFORCED)
- **1000-LINE TRIGGER:** When a file crosses 1000 lines, it **must** be refactored down to under 800 lines.
- **Refactoring rules:**
  - Split by **separation of responsibilities/logic** — each extracted piece must be its own coherent unit (a distinct component, a service, a utility, a hook, etc.)
  - **Do NOT** randomly move arbitrary lines into a new file just to reduce line count
  - **Do NOT** compact code by reducing readability (removing whitespace, combining statements, shortening names)
  - Valid refactoring: extracting a sub-component, moving a helper function to a utility file, splitting a large service into domain-specific services
  - Invalid refactoring: moving the bottom 200 lines of a file into `_part2.ts`, inlining multi-line expressions, removing blank lines

#### Type Safety (MANDATORY)
- **Frontend:** Every component, function, and variable must have proper TypeScript types
- **Backend:** Use Pydantic models for all API schemas and data validation
- **NEVER use `any` or skip type hints** without explicit justification
- Type safety ensures API contracts match exactly between frontend and backend

#### File Naming Conventions
**Frontend:**
- Components: PascalCase folder and files (e.g., `ShapeRenderer/ShapeRenderer.tsx`)
- Utilities: camelCase (e.g., `formatDate.ts`)
- Types: PascalCase (e.g., `Types.ts`)

**Backend:**
- snake_case for all Python files (e.g., `diagram_service.py`)
- Group related endpoints in router modules

#### Component Structure
Each component gets its own folder:
```
ComponentName/
  ├── ComponentName.tsx
  ├── ComponentName.module.css
  └── index.ts
```

#### Code Style
- **Code:** Concise, type-safe, and modular
- **Comments:** Minimal, focusing on *why* complex logic exists

### 8. Validation After Every Change (STRICTLY ENFORCED)
- **After every code change**, run the relevant type and lint checks:
  - Frontend: `cd frontend && pnpm type-check && pnpm lint`
  - Backend: `cd backend && uv run mypy app` and `../scripts/lint.sh`
- **Do NOT run `pnpm build`** during development — it breaks HMR (Hot Module Replacement). Build is only for CI/production.
- Fix all errors before moving on to the next task.

### 9. CRUD Verification (STRICTLY ENFORCED)
- **After implementing any API endpoint or frontend feature**, verify the full CRUD lifecycle works correctly:
  - **Create:** POST request creates the resource, returns correct response shape
  - **Read:** GET request returns the created resource with all fields matching the schema
  - **Update:** PUT/PATCH modifies the resource, returns updated state
  - **Delete:** DELETE removes the resource, subsequent GET returns 404
- **Frontend ↔ Backend contract:** After any change, confirm SWR fetcher receives the expected response structure and the UI renders it correctly
- Do NOT move to the next feature until the current CRUD cycle is verified end-to-end

### 10. Date & Time Display (STRICTLY ENFORCED)
- **Storage:** Backend stores all timestamps in UTC. Pydantic / SQLAlchemy columns stay UTC on the wire — do not pre-convert on the server.
- **Display:** The UI must always render timestamps in the **user's local timezone**, never UTC. "Edited 5 minutes ago", "Opened May 11, 2026 3:14 PM" — local. Never show `Z`, `UTC`, or `+00:00` in a user-visible label.
- **How to convert on the frontend:**
  - Parse the ISO-8601 UTC string with `new Date(value)` (browsers apply the local offset automatically).
  - Format with `toLocaleString()` / `toLocaleDateString()` / `toLocaleTimeString()` or the repo's existing relative-time formatter, **not** `.toUTCString()` / `.toISOString()`.
  - Relative-time helpers (e.g. `formatRelativeTime`) compare against `new Date()` (which is already local wall-clock) — no manual TZ math needed.
- **Never** use `date.getUTCHours()` / `getUTCDate()` for display. Those are wire-format helpers, not UX helpers.
- **Never** render a raw UTC string (`2026-05-11T14:00:00Z`) in a tooltip, table cell, hover card, or badge. Always format.
- **Test:** open a page that shows timestamps while your system clock is in a non-UTC zone (most dev machines are); the displayed time should match your watch, not Greenwich.

## Reuse-First Workflow (MANDATORY)

Code duplication, table proliferation, and forked common atoms are the #1 quality issue in this kind of repo. Before writing any new code, run the **Reuse-First** pre-flight in [`docs/REUSE_CHECKLIST.md`](docs/REUSE_CHECKLIST.md). It takes 60 seconds and is mandatory.

### Who triggers this — and when

**This rule applies whenever YOU (the agent) decide to create a new file, regardless of what the user said.** The user almost never says "create a new table" — they say "implement the comment-pin feature." It is YOUR responsibility, mid-implementation, to recognize "I'm about to write a new model / new component / new service / new migration" and STOP to run the reuse check first.

The agent self-triggers this rule. The `PreToolUse` hook will also fire when you call `Write` on a new file in a sensitive path (`backend/app/models/`, `backend/alembic/versions/`, `backend/app/services/`, `frontend/components/common/`), but do not rely on the hook — recognize the moment yourself and invoke the subagent BEFORE the `Write` call.

### Before writing a new component, hook, service, model, or migration

1. **Search the shared catalog first.** Read [`docs/COMMON_COMPONENTS.md`](docs/COMMON_COMPONENTS.md) (for any frontend atom) and [`docs/SCHEMA_REUSE.md`](docs/SCHEMA_REUSE.md) (for any backend table or column). These docs exist specifically to prevent forks of `RibbonButton`, duplicate `shape_property` tables, etc.
2. **Search for existing implementations.** Grep `frontend/components/common/`, `frontend/lib/`, `frontend/hooks/`, `backend/app/services/`, and `frontend/api/endpoints.ts` for similar names. The `reuse-scout` subagent does this systematically — invoke it when unsure.
3. **Prefer extending over forking.** If the existing atom *almost* fits, add a variant prop (`size`, `variant`, `intent`, slot content) — do NOT fork the file. Common atoms must be propped for cross-surface variation, never duplicated for "my page is slightly different." See `docs/COMMON_COMPONENTS.md` for the API of every existing atom.
4. **Prefer existing-table reuse over new tables.** When a piece of data plausibly belongs alongside an existing entity, add a column (or row in an existing key/value table) rather than introducing a parallel table. Adding a row almost always beats adding a new product-specific table. See `docs/SCHEMA_REUSE.md`'s "Common 'I should make a new table' moments" list.
5. **When in doubt, invoke `/before-write` or ask the user.** A 5-second clarifying question is cheaper than a duplicated component or table.

### Decision points where you MUST self-trigger

You must invoke `reuse-scout` or `schema-guard` (without being asked) whenever, mid-task, you find yourself thinking any of the following:

- *"I'll create a new table for ..."* → invoke `schema-guard`.
- *"I'll write a new model for ..."* → invoke `schema-guard`.
- *"I'll add a migration for ..."* → invoke `schema-guard`.
- *"I'll build a new component for ..."* → invoke `reuse-scout`.
- *"I'll write a new service for ..."* → invoke `reuse-scout`.
- *"I'll add a new hook / utility / formatter for ..."* → invoke `reuse-scout`.
- *"This is similar to X but different enough to fork ..."* → almost always wrong — invoke `reuse-scout` to confirm extension is impossible before forking.

**This is enforced** — `/audit-feature` will flag duplicated components and proliferated tables. Hooks (`UserPromptSubmit`, `PreToolUse`, `PostToolUse`) provide just-in-time reminders, but the agent's own judgment is the primary gate. The hooks are a safety net, not the primary enforcement.

## Multi-Agent Workflows

This repo uses a system of project-scoped subagents and slash commands to catch common mistakes before they ship. **The main agent will auto-delegate to these subagents when relevant.** You may also invoke them explicitly.

**Subagents** (in `.claude/agents/`):

| Subagent | Use when |
|---|---|
| `reuse-scout` | About to write any new component, service, hook, or utility — checks for existing implementations first |
| `schema-guard` | About to create any new SQLAlchemy model, Alembic migration, or table |
| `query-perf-reviewer` | After any backend change that touches SQLAlchemy queries — catches N+1 (especially document→pages→shapes→shape_data_items cascades), missing eager loading, unbounded results, missing indexes, missing caching on catalog data (templates, stencils, masters) |
| `swr-invalidation-checker` | After any frontend change that calls `mutationFetcher` — verifies `mutate(...)` cache invalidation is present (watch for tab-specific keys on DIAGRAM_ENDPOINTS.list) |
| `ui-fidelity-checker` | After any frontend UI change — catches hardcoded data, inline `<svg>`, missing memoization, direct `fetch()`, inline `/api/...` strings, inline static styles that should live in a `.module.css`. Can screenshot via Playwright MCP |
| `qa-engineer` | After any feature lands — end-to-end functional QA on the running app. Exercises every touched endpoint via curl (full CRUD + error paths + OpenAPI docs), verifies frontend↔backend type contracts field-by-field, drives the affected routes via Playwright MCP (golden path + empty/loading/error edge cases + console errors), runs a regression sweep across the primary routes, returns BLOCKER / WARNING / PASS with a final verdict. Requires the dev servers to be running. This is functional verification — NOT static analysis (that's `/audit-feature`). |
| `merge-conflict-resolver` | When there are Git conflict markers — preserves both sides' intent and ALWAYS asks before overwriting branch-intent regions (feature flags, A/B variants, disabled features). Also verifies the Alembic chain post-merge: detects dual-head state (silent — no Git conflict is raised when each side added its own migration file) and re-parents the newer migration linearly per project rules (NEVER creates a merge revision). |
| `coderabbit-fixer` | To apply CodeRabbit (or other automated reviewer) suggestions. **Auto-delegated** the moment the main agent detects CodeRabbit-style content in the user's message (see "Auto-delegation triggers" below) — `/fix-coderabbit` is the explicit alias. Accepts pasted comments or a PR number. Same branch-intent guardrail as the conflict resolver. |

**Slash commands** (in `.claude/commands/`):

- **`/before-write <description>`** — pre-flight before writing new code. Runs `reuse-scout` (+ `schema-guard` if data storage is involved) and returns a REUSE / EXTEND / BUILD NEW verdict. Use this at the start of every non-trivial feature.
- **`/audit-feature`** — multi-agent sweep of the current branch diff vs `main`. Spawns up to 5 subagents in parallel and consolidates findings — **static analysis** (reuse, schema, queries, SWR invalidation, UI fidelity). **Run this before `/qa`** (it's step 0 of the End-of-Scope Verification Loop).
- **`/qa [description]`** — end-to-end **functional** QA gate. Spawns `qa-engineer` against the running dev servers. Verifies that every touched endpoint actually works (full CRUD lifecycle + 404 / 422 / 409 error paths + OpenAPI docs), that frontend TS types match backend Pydantic schemas field-by-field, that the affected routes render correctly via Playwright (golden path + empty / loading / error edge cases + no console errors), and that the primary routes haven't regressed. Returns a clear ✅ READY TO SHIP / ❌ NOT READY TO SHIP verdict. **This is the last gate before a feature is declared done.**
- **`/resolve-conflicts`** — invoke `merge-conflict-resolver` on the current working tree. Will detect branch-intent flags and stop to confirm before overwriting anything intentional. Also runs an Alembic chain check when `backend/` was touched — surfaces dual-head state (which Git does not flag as a conflict) and re-parents the newer migration linearly per project rules.
- **`/fix-coderabbit [PR# or pasted comments]`** — invoke `coderabbit-fixer`. Apply SAFE suggestions automatically, surface STRUCTURAL ones for decision, ALWAYS confirm before touching branch-intent regions.

**Hooks** (in `.claude/settings.json`) provide just-in-time reminders:

- `UserPromptSubmit` — if you mention "new table / model / migration / component / page," you get a reuse reminder.
- `UserPromptSubmit` — if the prompt contains CodeRabbit markers (`@coderabbitai`, `Potential issue`, `Refactor suggestion`, `Nitpick`, a ` ```suggestion ` block, `Summary by CodeRabbit`, …), you get an auto-delegation reminder pointing at `coderabbit-fixer`.
- `PostToolUse` after editing a migration → `schema-guard` reminder.
- `PostToolUse` after editing a `frontend/components/**/*.tsx` → reuse / variant-prop reminder.
- `PostToolUse` after editing a `frontend/app/**/*.tsx` → UI-fidelity reminder.
- `PostToolUse` when a diff contains `mutationFetcher` without `mutate(` → SWR-invalidation reminder.
- `Stop` (end of session) → reminder to run `/audit-feature` (static) **and** `/qa` (functional) if code changed.

Most hooks are **advisory** (warn loudly, don't block) — the `UserPromptSubmit` and `PostToolUse` hooks emit reminders but never halt execution. The **exception** is the `Stop` hook: it can emit `decision: block` when validation markers (`frontend.json`, `backend.json`, `audit-feature.json`, `qa.json`) are missing or stale relative to the current `git status`. Markers are written automatically by the `PostToolUse(Bash)` hook after a successful gate command, and invalidated automatically by the `PostToolUse(Write|Edit|MultiEdit)` hook when the touched file is under `frontend/` or `backend/`. See the *End-of-Scope Verification Loop* section's "Marker-backed enforcement" subsection for the full lifecycle. The audit step (and the Stop-hook block) is what actually gates "done."

### Auto-delegation triggers (MANDATORY)

Some subagents must fire **without waiting for the user to type a slash command**. The main agent has to recognize the trigger pattern and spawn the subagent itself. Today there is one such trigger; others may be added.

**CodeRabbit review content → spawn `coderabbit-fixer` (sonnet)** the moment the user's message exhibits ANY of:

- Literal mentions: `CodeRabbit`, `@coderabbitai`, `coderabbit.ai`, `coderabbit-ai`.
- CodeRabbit comment headers / phrases: `Potential issue`, `Refactor suggestion`, `Nitpick`, `Actionable comments posted: <N>`, `Outside diff range comments`, `Comments suppressed due to low confidence`, `Summary by CodeRabbit`. The italic-emoji forms (`_:warning: Potential issue_`, `_:hammer_and_wrench: Refactor suggestion_`, `_:pencil2: Nitpick_`) count.
- A pasted ` ```suggestion ` code-fence block (the GitHub suggestion format CodeRabbit uses).
- A `<details><summary>...CodeRabbit...</summary>` collapsible block.
- A PR number / URL paired with words like `fix`, `apply`, `address`, `respond to` AND the words `comments`, `review`, `feedback`, `suggestions`.

When the trigger fires (single comment, single paste, or drip-fed sequence):

1. **Parse the target file(s)** from each comment. CodeRabbit's standard format includes either a `path/to/file.ts:42-50` reference or a fenced `# path/to/file.ts` header. Capture the path.
2. **Look up the in-flight CR-fixer registry** that the main agent keeps in conversation state. The registry maps `target_file → { agent_id, started_at, status }`. (No on-disk file — this is mental bookkeeping for the duration of the session.)
3. **Same file already in flight AND the fixer is still genuinely alive in the in-flight registry?** → forward this comment via `SendMessage` to that fixer's `agent_id`. The fixer processes additional same-file comments serially within its own scope. **Caveat:** if the fixer is already in `AskUserQuestion`-wait state (i.e. it has returned its report and is no longer running), it is dead — fall through to step 4 and spawn a fresh fixer with the new comment instead. SendMessage is for live agents only.
4. **New file (or parse-fail / unknown file)?** → first acquire a per-file lock so another Claude window with the same paste can't spawn a parallel fixer on the same file:
   ```bash
   CR_KEY="cr-fixer:$(printf '%s' "$FILE" | sha1sum | cut -c1-12)"
   if ! bash .claude/lib/session-lock.sh acquire "$CR_KEY" "$CLAUDE_SESSION_ID" --note "$FILE"; then
     # Another window is fixing this file — skip with one-line "deferring to other window" note.
     continue
   fi
   ```
   If acquire succeeded, spawn a fresh `coderabbit-fixer` with **`run_in_background: true`** and the comment as the suggestion payload, passing `CR_LOCK_KEY=$CR_KEY` and `CR_SESSION_ID=$CLAUDE_SESSION_ID` into the prompt so the fixer can release on exit. Add a registry entry.
5. **Announce in one short sentence** before any tool call: *"Detected CR comment for `frontend/views/HomeView/HomeView.tsx` — spawning fixer #3 in background."* or *"Detected CR comment for `HomeView.tsx` — forwarding to in-flight fixer #1 via SendMessage."*
6. **Multiple comments in a single message** → parse each, group by file, spawn/forward in one tool-use batch (parallel Agent calls in the same message for new files).
7. Do NOT ask the user to confirm the delegation — the trigger IS the confirmation.
8. Do NOT pre-categorize the suggestions yourself; that's the subagent's job.
9. **Status reporting** — every subsequent turn while any CR fixer is in flight must include the `## In-flight` block (see *Long-Running Processes* below). The main agent stays free to handle other requests in the meantime; do NOT block on a fixer.

**Why grouped-by-file, parallel across files?**
- Different files → no edit conflicts → spawn in parallel safely.
- Same file → serialize into one fixer to avoid stale-`old_string` Edit failures and last-writer-wins races. The fixer accumulates comments via `SendMessage` and emits a single consolidated report.
- Cross-file conflicts that DO happen (rare — e.g. both fixers refactor a shared import) fail loud on the harness's Edit guard; the affected fixer re-Reads and retries automatically.

The `UserPromptSubmit` hook above will print a reminder when the pattern matches, but the **agent's own judgment is the primary gate**. The hook is a safety net. The subagent's "Detection signals" + "Concurrency model" sections in [`coderabbit-fixer.md`](.claude/agents/coderabbit-fixer.md) are the canonical references — keep them in sync if you extend the patterns.

## Subagent Verdict Handoff (MANDATORY)

A subagent report is the **prelude** to action, never the end of the turn. The main agent must classify every item in a subagent's output into one of three classes and respond accordingly — **on the same turn**, before stopping.

### The three handoff classes

| Class | When | Main-agent response |
|---|---|---|
| **AUTO-EXECUTE** | Clear, low-risk, unambiguous action with no design tradeoff (`use this existing atom`, `apply this typo fix`, `READY TO SHIP`, `pick selectinload here`, `add this missing index`). | Execute it in the same turn without asking. Don't print the report and stop. Don't surface a "want me to apply this?" question. |
| **CONFIRM** | Touches branch-intent, schema, multi-option design, or any code change to a shared atom / common component. Includes every `NOT READY TO SHIP` blocker the user could reasonably defer. | Use `AskUserQuestion` immediately (still in the same turn). Batch into one question with multiple sub-questions when there are several. Do NOT execute first, do NOT print and stop. |
| **ADVISORY** | Informational only — caching opportunities, regression-sweep notes, coverage gaps, statistical findings without a single concrete fix. | Surface to the user as-is. No execution, no question. |

### Per-subagent classification map

Each agent's spec carries its own "Output handoff classes" section; this table is the canonical index:

| Subagent | Verdict / finding | Class |
|---|---|---|
| `reuse-scout` | `REUSE` | AUTO-EXECUTE |
| `reuse-scout` | `EXTEND` (shared atom is being modified) | CONFIRM |
| `reuse-scout` | `NO MATCH` (proceed-to-build is a design choice) | CONFIRM |
| `schema-guard` | `REUSE` | AUTO-EXECUTE |
| `schema-guard` | `EXTEND` (schema / migration impact) | CONFIRM |
| `schema-guard` | `NEW TABLE` | CONFIRM |
| `query-perf-reviewer` | every HIGH or MEDIUM finding | CONFIRM (each fix is a code change) |
| `query-perf-reviewer` | ADVISORY (caching, etc.) | ADVISORY |
| `swr-invalidation-checker` | every missing-`mutate(...)` | CONFIRM |
| `ui-fidelity-checker` | hardcoded-data / inline-`<svg>` / convention-bypass | CONFIRM |
| `ui-fidelity-checker` | memoization / visual-verification notes | ADVISORY |
| `qa-engineer` | `✅ READY TO SHIP` | AUTO-EXECUTE (declare done; trigger Stop) |
| `qa-engineer` | `❌ NOT READY TO SHIP` + BLOCKERS | CONFIRM each blocker |
| `qa-engineer` | WARNINGS | CONFIRM batch (fix-or-defer per warning) |
| `audit-feature` | HIGH finding | CONFIRM each |
| `audit-feature` | MEDIUM finding | CONFIRM batch |
| `audit-feature` | ADVISORY finding | ADVISORY |
| `coderabbit-fixer` | SAFE fix | AUTO-EXECUTE (already does) |
| `coderabbit-fixer` | STRUCTURAL or FLAGGED | CONFIRM (already does) |
| `coderabbit-fixer` | AMBIGUOUS | ADVISORY |
| `merge-conflict-resolver` | SAFE-UNION / SAFE-PREFER-MAIN / SAFE-PREFER-BRANCH | AUTO-EXECUTE (already does) |
| `merge-conflict-resolver` | FLAGGED / AMBIGUOUS | CONFIRM (already does) |

### Main-agent protocol after every subagent return

1. **Parse** the report into items.
2. **Classify** each item per the table above.
3. **Run AUTO-EXECUTE items now** — apply the edit, call the next tool, declare done. No "I'll do that next."
4. **Use `AskUserQuestion` for CONFIRM items** — batch into a single multi-question call when possible, with options "Apply", "Skip", "Custom".
5. **After the user answers, NEVER `SendMessage` the originating subagent.** By the time `AskUserQuestion` resolves, the subagent that produced the finding has already returned and exited — its `agent_id` is dead. SendMessage will either fail with "tool not available" or silently no-op. Instead pick one of:
   - **Apply the answer directly** (preferred for single-edit decisions — the main agent has full file-edit tools and the answer is unambiguous).
   - **Spawn a fresh subagent of the same type** with the user's answer baked into the prompt (use this when the follow-up work is itself multi-step — e.g. resume a partially-done CR fix run, finish a half-resolved merge).
   `SendMessage` is reserved exclusively for the *still-alive background-agent* case — i.e. forwarding an additional CodeRabbit comment for the same file to a fixer that is genuinely still running in the in-flight registry. It is NOT the AskUserQuestion-response channel.
6. **List ADVISORY items in the response** for the user's awareness, but do not gate the turn on them.
7. **Never end the turn with an un-actioned AUTO-EXECUTE item.** That's the failure mode this rule was added to fix.

The `## Long-Running Processes` rule below (in-flight registry, `## In-flight` status block) still applies — AUTO-EXECUTE items that themselves take >30s (e.g. `pnpm reset`) go to background mode, with the agent monitoring rather than blocking.

The post-action check enforcement (the Stop hook reads the `.claude/.validated/*` markers and *blocks* the turn if any gate is stale) catches the most common slip — an AUTO-EXECUTE that landed code without re-running type-check + lint. See *End-of-Scope Verification Loop* below.

## Long-Running Processes (MANDATORY)

The main agent **must not block** on long-running work. Every command or subagent the agent judges will take more than ~30 seconds — and every command in the *always-background categories* below — runs with `run_in_background: true`, gets tracked in the in-flight registry, and is reported via a per-turn `## In-flight` status block. Between status updates the agent is free to handle unrelated requests, read files, and edit code.

### Always-background categories (no judgement needed)

| Command / Spawn | Tool + mode |
|---|---|
| `./run.sh`, `./run.sh --dev`, `pnpm dev` (frontend or backend dev server) | `Bash(run_in_background: true)` + `Monitor` tailing for "ready" / "Listening on …" |
| `pnpm build`, `next build` | `Bash(run_in_background: true)` + `Monitor` for "Compiled" / "Failed" |
| `pnpm install`, `uv sync`, `pip install` | `Bash(run_in_background: true)` |
| `pnpm reset`, `pnpm migrate`, `uv run alembic upgrade head` (any DB schema op) | `Bash(run_in_background: true)` |
| Large `find` / `grep -r` over the entire tree | `Bash(run_in_background: true)` |
| `qa-engineer` agent invocations | `Agent(run_in_background: true)` |
| `coderabbit-fixer` instances (per *Auto-delegation triggers*) | `Agent(run_in_background: true)` |
| `audit-feature`'s 5 parallel subagents | **Foreground** (orchestrator needs the consolidated report) — but listed in the `## In-flight` block while running |
| Any other Bash the agent estimates will take >30 s | `Bash(run_in_background: true)` |

Quick stuff stays foreground: `curl`, `cat`/`Read`, `grep` over a scoped path, single `Edit`, `git status`, `git diff`, JSON validation.

### In-flight registry (conversation state, not on disk)

While the session has any backgrounded work alive, the agent keeps a running map:

```text
in_flight = [
  { id: "bash-abc123",   kind: "bash",  command: "./run.sh --dev",                  started: "10:42:01" },
  { id: "agent-xyz789",  kind: "agent", command: "qa-engineer",                     started: "10:42:18" },
  { id: "agent-cr-1",    kind: "agent", command: "coderabbit-fixer (HomeView.tsx)", started: "10:44:11" },
]
```

When an entry completes or errors, surface it once (next turn) with `✅ done` or `🔴 errored`, then remove it.

### `## In-flight` status block (per-turn protocol)

On every turn where at least one entry exists in the registry, the response must include a block with the exact heading `## In-flight` and the following columns:

```text
## In-flight
| # | Kind  | Started  | Elapsed | Latest                                       | Status |
|---|-------|----------|---------|----------------------------------------------|--------|
| 1 | bash  | 10:42:01 | 02:17   | `Compiled successfully in 1240ms`            | 🟢 running |
| 2 | agent | 10:42:18 | 02:00   | (qa-engineer) checking `GET /api/diagrams`   | 🟢 running |
| 3 | agent | 10:44:11 | 00:07   | (coderabbit-fixer #3) reading `HomeView.tsx` | 🟢 running |
```

- **Started** is the wall-clock start time. **Elapsed** is `MM:SS` since `started`.
- **Latest** is a one-line excerpt — for bash, the most recent stdout line (refresh via `BashOutput` with a `since` timestamp, or `Monitor` for streaming); for agents, a short paraphrase of their latest action (refresh via `TaskOutput`).
- **Status** emoji: 🟢 running · 🟡 waiting (e.g. polling a health endpoint) · ✅ done (one final turn, then drop) · 🔴 errored (one final turn with the error excerpt, then drop after the user acknowledges or the agent acts on it).
- On turns where the registry is empty, **omit the block entirely** — keeps responses tight.

### Polling rhythm

You do **not** need to poll on every turn. Refresh the registry only when:
- You're about to emit a turn that will show the `## In-flight` block (so the data is fresh).
- A user message asks about progress.
- A status-dependent decision is coming up (e.g. qa-engineer Step 0 polls server health).

Use `BashOutput(bash_id, since=<last_seen_ts>)` for non-streaming bash; `Monitor` for streaming logs you want to react to line-by-line (e.g. waiting for "ready" in a dev-server log); `TaskOutput(agent_id)` to peek at a backgrounded subagent.

### Non-blocking guarantee

The main agent never sleeps waiting for a background job. If the next user request is independent, just answer it (with the status block appended). If it depends on a background job's completion, say so explicitly and `Monitor` / `BashOutput` / `TaskOutput` until ready — but only at that decision point, not preemptively.

### Stop-hook safety net

The `Stop` hook in `.claude/settings.json` warns at end-of-session if any background entry is still in the registry, so an unfinished long-running job is never silently abandoned.

### Live progress tracking for long-running tasks (MANDATORY)

Any backgrounded task that takes more than ~30 s must surface **live progress** to the user — not just an opaque "running, will tell you when done" status. Concretely:

1. **Bash backgrounded with `run_in_background: true`** that emits incremental stdout (servers booting, builds compiling, migrations running, log tails): use the **`Monitor`** tool with a stdout filter that emits one short line per meaningful event. The user sees a notification per event as they happen. Examples:
   - Dev-server boot: `Monitor` with `tail -f dev.log | grep --line-buffered -E "Ready in|Compiled|Error|Failed"`.
   - Long migration / seed: emit one line per major phase.
   - Build watch: emit one line per recompile cycle.
2. **Sub-agent backgrounded via `Agent(run_in_background: true)` — MUST pair with a Monitor in the SAME tool-use batch.** Spawning a backgrounded Agent without an accompanying Monitor is a protocol violation. The agent's JSONL transcript file lives at `/tmp/claude-1000/<project>/<session>/tasks/<agent_id>.output`. **Do NOT `Read` it** (it's the full transcript and will overflow context). Instead, point `Monitor` at the project's parser: [`.claude/scripts/agent-progress-monitor.sh`](.claude/scripts/agent-progress-monitor.sh) `<transcript-path>` — extracts `tool_use` names + first 90 chars of `input.command`/`input.description`/etc, one notification per event. Concretely, every backgrounded Agent spawn emits **two** tool calls in the same message:
   - `Agent(... run_in_background: true)` → returns `agentId` and `output_file`.
   - `Bash("bash .claude/scripts/agent-progress-monitor.sh <output_file>", run_in_background: true)` — opened in parallel so the user sees the agent's tool-call stream as it happens. (Alternatively, the `Monitor` tool wrapping the same command — pick whichever the harness supports for the current session.)

   When dispatching N agents in parallel (e.g. `/fix-coderabbit` with multi-file scope), pair each Agent call with its own Monitor call in the same parallel batch — N agents → 2 N tool calls.
3. **Multiple concurrent long-runners**: keep emitting the `## In-flight` block on every turn (per *Long-Running Processes* protocol). The Monitor stream is in addition to — not a replacement for — the in-flight block.
4. **Cap the stream**: filter aggressively. The Monitor tool auto-stops if events are too frequent. Better to emit one line per phase than one line per stdout chunk.

The user should never feel like they're staring at a blank "loading…" — surface real activity.

### Stall recovery protocol (MANDATORY)

A backgrounded Agent can stall — the harness's stream watchdog kills it after no progress for ~600 s and emits `<status>failed</status>` with reason "Agent stalled". When this notification arrives, the in-flight analysis is **not lost** — it's still in the transcript JSONL — but the main agent must not `Read` the file directly (context overflow). Instead:

1. **Run the recovery extractor IMMEDIATELY** (same turn the failure notification arrives):
   ```bash
   bash .claude/scripts/extract-last-agent-state.sh <output_file> 6
   ```
   This prints the last 6 meaningful events: tool calls (with arg previews) and assistant-text excerpts. Output is capped at ~4 KB so it fits comfortably in tool result space.
2. **Inspect the extracted state.** Usually the agent had completed its analysis and was mid-Edit / mid-Bash when killed. Three recovery paths, pick the one that fits:
   - **Finish in-line.** If the last assistant message contains a clear plan (e.g. "I'll apply `set -o pipefail` on line 23") and the change is small, apply the Edit yourself in the same turn. Document in your response that you completed the stalled agent's plan.
   - **Re-spawn with context.** If the work is larger or needs re-verification, spawn a fresh agent of the same type with the extracted state as the first part of the prompt: *"The previous fixer instance stalled mid-analysis. Its last conclusion was: <text>. Resume from there — verify the conclusion still holds and apply the fix."* Pair the new spawn with a Monitor per rule #2 above.
   - **Surface to user.** If the work needs a human decision regardless, paste the extracted analysis into your `AskUserQuestion` so the user sees what the agent figured out before it died.
3. **Never let stalled work silently disappear.** Even if you decide to abandon the task, the response must explicitly say "stalled agent #N was abandoned — its extracted last state was: …" so the user can decide whether to re-run.
4. **Same protocol applies to `🔴 errored` agents** that didn't stall but exited with an error — extract the last state, recover or surface.

The `.claude/scripts/extract-last-agent-state.sh` helper is the single supported tool for this — it's safe to call (no side effects, capped output) and works on any sub-agent transcript regardless of agent type.

### Don't start a server that's already running (MANDATORY)

Before launching `./run.sh`, `./run.sh --dev`, `pnpm dev`, or any other dev-server / daemon command, **probe whether it's already up**:

```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000   # frontend
curl -s -o /dev/null -w "%{http_code}" http://localhost:8000/api/health  # backend
```

- **200 / 3xx** → the user already has it running (probably in their own terminal). **Do NOT start your own.** Just use the running instance for whatever you need (curl, Playwright, etc.). Starting a duplicate fails noisily on Linux (`Address already in use`) and silently on macOS (next picks an unexpected port like `:3001`, breaking every downstream URL assumption).
- **000 (connection refused)** → it's down; only then start it via `Bash(run_in_background: true)` and register it in the in-flight registry.

If you start a server yourself, you also own stopping it on completion (see *Cleanup before declaring done* below). If the user started it, **leave it alone** at the end of the task too — they're using it.

This rule also applies to other listening services (e.g. `pnpm assets` watching, Playwright codegen sessions). Probe first, start second.

### Cleanup before declaring done (MANDATORY)

Before you tell the user a task is finished, **stop every dev server, daemon, and long-running bash you started during the task**. The user does not want orphaned processes holding ports `:3000` / `:8000` after the work is shipped. Concretely:

1. Walk the in-flight registry. For every `bash` entry that runs a dev server, build watcher, or otherwise stays alive on its own (`./run.sh`, `./run.sh --dev`, `pnpm dev`, `next dev`, `uvicorn`, `npm run start`, `pnpm reset` if still pending, `tail -f`, `Monitor` watches, etc.) → call `TaskStop` on its `task_id`. **This is the primary cleanup mechanism** — it only stops processes you spawned, never anything else on the machine.
2. For agents that have already completed, simply drop them from the registry.
3. **Verify agent-owned processes are stopped.** For each port tied to a server you started (i.e. it is in your in-flight registry), `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000` (or `:8000`) should return `000` (connection refused). If the port is still bound, the most likely cause is a process you forgot to register; check `lsof -i:3000` and `TaskStop` it. If the pre-task probe showed a user-owned server on a port (200/3xx before you started anything), that same 200/3xx after cleanup is expected and correct — do not flag it as an error or attempt to kill it.
4. Only then write the final completion message. The `## In-flight` block should be **absent** on the final turn — its presence means cleanup is incomplete.

**Do NOT default to `./scripts/kill.sh` (or `pnpm kill`).** That script uses `lsof -t -i:PORT | xargs kill -9` and will kill **anything** listening on `:3000` / `:8000` — including VS Code Remote forwarders, SSH tunnels, code-server / Codespaces preview tunnels, or any other tool the user has bound to those ports. Use it only as a deliberate last resort when:
- `TaskStop` on the registered task didn't actually free the port, AND
- You've confirmed via `lsof -i:PORT` that the remaining process IS one of our dev servers (uvicorn / next / node / pnpm), AND
- You've told the user you're about to do a port-level kill.

Exception: if the user asked you to **leave** something running (e.g. "keep the dev server up while I poke around"), respect that and skip the cleanup. Otherwise the default is "shut everything down via `TaskStop`."

This rule applies whether the work was successful or you're bailing partway — orphaned dev servers are noise either way.

### Delete Playwright screenshots before declaring done (MANDATORY)

Every screenshot the Playwright MCP captures during verification (`mcp__playwright__playwright_screenshot`, `mcp__playwright__playwright_save_as_pdf`, anything emitted by `qa-engineer` / `ui-fidelity-checker` runs, codegen artifacts) is **transient** — it exists only so you can eyeball the UI in the same turn. None of it belongs in the repo or in the user's working tree.

Before the final completion message:

1. **Find what Playwright wrote.** The `executeautomation/playwright-mcp-server` defaults to the current working directory when no `path` is supplied (typically `/home/navi/repos/rl_discord/`), and honors any explicit `path` you passed. List both:
   ```bash
   # CWD-default landing zone (most common)
   find . -maxdepth 2 -type f \( -name "*.png" -o -name "*.jpg" -o -name "*.jpeg" -o -name "*.pdf" \) \
     -newer CLAUDE.md -not -path "./node_modules/*" -not -path "./public/*" -not -path "./frontend/public/*" -not -path "./.git/*" 2>/dev/null
   # Plus any explicit paths you used in your screenshot calls this turn
   ```
2. **List before deleting, confirm each.** The broad `-newer CLAUDE.md` filter can match unrelated untracked image/PDF files in the repo root that just happen to be newer (e.g. a screenshot the user dropped in `~/Downloads`-style flows, a PDF they were inspecting). Print the candidate list first, then for each candidate verify it is a Playwright-session artifact — prefer the **explicit paths you passed to `mcp__playwright__playwright_screenshot` / `playwright_save_as_pdf` this turn** as the authoritative deletion list, and only fall back to broad-find matches you can positively identify (e.g. created within the last few minutes by a screenshot tool call in this transcript). When in doubt, leave the file in place and surface it to the user.
3. **Delete each confirmed match.** `rm -f <path>` per file. Never `rm -rf` a directory — only the files Playwright wrote this session.
4. **Skip these — they are NOT Playwright artifacts:** anything under `public/`, `frontend/public/images/`, `frontend/public/svg/` (those are real product assets), anything checked into git (`git ls-files | grep <path>` returns a match), and anything the user explicitly asked you to save.
5. **Codegen sessions** (`mcp__playwright__start_codegen_session` / `end_codegen_session`): call `mcp__playwright__end_codegen_session` before exiting, and delete its output file.
6. **Verify cleanup.** Re-run the `find` from step 1 — should return empty.

Exception: if the user asked you to **keep** a specific screenshot (e.g. "screenshot this and attach it to the PR description") respect that and skip just that file. Default is delete-everything.

## Branch-Intent Guardrail (MANDATORY for any agent that rewrites code)

A developer's branch often contains *intentional* deviations from `main` or from a reviewer's defaults — e.g., a Ribbon tab is deliberately hidden behind a flag, a component swaps in alternate UI for an A/B test, a service path uses different logic for a preview launch. These deviations look like "bugs" to a merge tool or to CodeRabbit, but silently rewriting them destroys the developer's work.

Both the `merge-conflict-resolver` and `coderabbit-fixer` agents implement a strict guardrail:

1. **Detect intentional deviations.** Signals: branch-only comments (`// disabled`, `// feature-flag`, `// A/B`, `// temporarily`, `// TODO: re-enable`, `// hidden for ...`, `// preview only`, `// dev only`), branch-only props (`enabled={false}`, `hidden`), branch-only conditional rendering, and branch commit messages mentioning "disable / hide / experiment / feature-flag."
2. **Surface them as a separate "Branch-intent flags" section** in the agent's output, distinct from safe-to-fix changes.
3. **Never auto-apply** a change that touches a flagged region. The agent MUST use `AskUserQuestion` for each flag (keep branch / accept change / merge both). **No exceptions, even when the suggestion looks obviously right.**
4. **Document the decision** in the post-fix summary.

Any other agent that rewrites code in a branch (including future-added agents) MUST follow this same guardrail.

## Subagent Destructive-Git Prohibition (MANDATORY)

**No subagent — regardless of role — may ever run a destructive or shared-state git operation.** When the main agent dispatches multiple subagents in parallel (e.g. `/fix-coderabbit` fans out one fixer per file, `/audit-feature` runs five auditors), they all share the same working tree. A single destructive git call from one subagent will silently clobber every other subagent's in-flight edits, corrupt their `Edit`'s `old_string` matches, or — worse — discard work the user hasn't reviewed yet.

The following commands are **forbidden** in any subagent's `Bash` calls. The main agent uses them rarely, and only with explicit user confirmation:

- `git stash`, `git stash pop`, `git stash apply`, `git stash drop`
- `git reset --hard`, `git reset --merge`, `git restore .`, `git checkout .`, `git checkout -- <path>`
- `git clean -f`, `git clean -fd`, `git clean -fx`
- `git rebase`, `git merge`, `git cherry-pick`, `git revert`
- `git branch -D`, `git branch --delete --force`
- `git push --force`, `git push --force-with-lease`, `git push -f`
- `git commit` of any kind (per existing Git Workflow rule)
- `git config <anything>`

**Read-only git operations are fine and encouraged** — `git status`, `git diff`, `git log`, `git show`, `git blame`, `git rev-parse`, `git ls-files`, `git config --get` (read-only form). These are how a subagent inspects branch state without mutating it.

**Why this rule exists:** when multiple subagents run in parallel on a shared working tree, a single destructive git call from one of them silently clobbers every other subagent's in-flight edits. Subagents must verify their changes via `tsc --noEmit` / `pnpm lint` on the live working tree and classify their scope as clean by confirming the type-check errors are NOT in files they touched — not by trying to isolate their changes.

**Subagent authors** (`.claude/agents/*.md`): when defining a new agent, do NOT list destructive git commands in any example. If the agent needs to *verify* a change in isolation, the correct mechanism is `git diff HEAD -- <path>` (read-only) to inspect what was changed, not `git stash` to remove it.

**Main agent enforcement**: when reviewing a subagent's transcript (via `extract-last-agent-state.sh` or `TaskOutput`), if you spot any forbidden command, surface it to the user immediately as a protocol violation and check whether other fixers were affected. Do NOT silently let it pass.

## UI Verification (MANDATORY)

Two-part rule applied to every UI change.

### Part A — Clarification gate

If the spec is ambiguous in any of these dimensions, the agent MUST use `AskUserQuestion` **before** writing code:

- **Data shape:** what fields, what types, what API endpoint.
- **Edge cases:** empty state, loading state, error state, "no results" state (e.g. an empty page with no shapes, an empty Recent list, a stencil with no matching masters under the search filter).
- **Logic:** branching behavior, validation rules, what triggers what.
- **Layout:** breakpoints, alignment when content overflows, persistent-pane behavior (server rail, channel list, member list) at narrow widths, pane widths.
- **Copy:** exact text, pluralization, date format.

"Implementing something close enough" without clarification is the source of a primary issue (UI not logical / doesn't match). Stop and ask. A 5-second question is cheaper than a redo.

### Part B — Visual gate

After implementing a UI change, the agent MUST verify visually before declaring done:

- **Use the Playwright MCP** (configured in `.mcp.json`) to navigate to the affected route on `http://localhost:3000` and capture a screenshot.
- **State explicitly** what was verified: "Screenshotted `/edit/1`. Verified: Ribbon renders all five tabs, Shapes pane shows real masters, page tab strip populated." Don't say "looks good" without a screenshot to back it up.
- **If a reference is provided**, compare side-by-side. If no reference, eyeball the result against `discord.com` conventions (see "Discord Domain Notes" section).
- **Test the golden path AND at least one edge case** (empty / error / loading) — the dev server allows toggling these.
- **Delete every screenshot you captured before declaring done** — they are transient eyeballing artifacts, not repo content. See *Delete Playwright screenshots before declaring done* under *Cleanup before declaring done*.

For non-UI changes, this rule does not apply.

## Environment & Mental Model
- **Trust the Stack:** Never doubt the environment. HMR (Hot Module Replacement) and the Backend server reload work perfectly.
- **Troubleshooting:** If changes are not reflecting, **do not** suggest killing/restarting the server. Assume the mistake lies in the code implementation or file saving, not the toolchain.

## Commands
### Frontend Development
```bash
cd frontend
pnpm install                # Install dependencies
pnpm dev                    # Start dev server (http://localhost:3000)
pnpm build                  # Production build (CI only, do NOT run during dev)
pnpm lint                   # Run ESLint
pnpm type-check             # Run TypeScript compiler
```

### Backend Development
```bash
cd backend
uv sync                     # Install dependencies
./run.sh                    # Start uvicorn with auto-reload (http://localhost:8000)
uv run mypy app             # Type check with mypy
```

### Root Level
```bash
./run.sh --dev              # Run both frontend and backend in dev mode
./build.sh --dev            # Build both frontend and backend for development
./build.sh                  # Production Docker image build (pulls DB snapshot)
./build.sh --force-pull     # Force-refresh the DB snapshot before building
./scripts/lint.sh           # Run backend linter (Ruff)
```

### Database & Migrations
```bash
pnpm migrate                # Run Alembic migrations (use ./scripts/migrate.sh for advanced commands)
pnpm seed                   # Re-run seed scripts
pnpm seed:empty             # Reseed an empty catalog (current user + grader infra only)
pnpm reset                  # Reset database and re-run migrations + seeds
pnpm reset:empty            # Reset to an empty seeded state
```

**Remember:** We are using **PNPM** (not npm/yarn) for frontend and **UV** for backend.

## Database & Migration Troubleshooting
When encountering DB / schema / Alembic sync issues:

1. **First:** Run `pnpm reset` to check if it's an intermittent issue
   - This resets the database and re-runs all migrations + seeds
   - Often resolves temporary sync problems

2. **If not resolved:** Debug the underlying issue
   - Check migration files for conflicts
   - Verify model definitions match migration expectations
   - Ensure foreign key relationships are correct

3. **Use `pnpm migrate`** for proper migration handling
   - Always use this script instead of running Alembic commands directly
   - Ensures consistent migration execution

4. **Multiple migration heads / chain integrity:** Always fix the chain to be **linearly chained** — never create a merge migration file. Re-parent the newer migration's `down_revision` onto whichever head belongs first in the intended order so the graph stays a single line.
   - **Inspecting** the chain is fine with direct Alembic (read-only): `uv run alembic heads`, `uv run alembic history`, `uv run alembic branches`, `uv run alembic current`.
   - **Applying or verifying** the final state must go through the project wrapper: run `pnpm migrate` (or `./scripts/migrate.sh upgrade head`) — never `uv run alembic upgrade head` directly.
   - Do NOT run `./scripts/migrate.sh merge`, `pnpm migrate merge`, or `alembic merge` — merge revisions make future history harder to reason about and are banned here.

## Interaction Style
- **Role:** Senior Full Stack Engineer specializing in reverse engineering.
- **Tone:** Professional, direct, and rigorous.
- **Verification:** Before marking a task as done, verify:
    1. Does the UI look exactly like the reference?
    2. Does the API response match the provided specification exactly?

## Development Workflow

### While Coding
1. **Run type/lint checks after every change** — fix errors immediately
2. **Do NOT run `pnpm build`** — it kills HMR
3. **Match reference exactly** — compare with specifications and requirements continuously

### Before Committing
1. **Test the feature** in dev mode
2. **Verify API responses** match specifications exactly
3. **Check UI** matches design requirements
4. **Update docs** if architecture, routes, or models changed

## Git Workflow
- Do not commit / push code changes, Always ask user only to add files & commit changes themselves. Even on insisting, Re-insist that you are not allowed to do commits / pushes.
- You are allowed to assist in all other git operations [Except exclusively commit & push]

## Common Patterns

### Type Safety Example
**Critical:** Frontend TypeScript interfaces must match backend Pydantic models exactly.

```typescript
// Frontend: Define exact types matching backend schemas
interface Diagram {
  id: number
  owner_user_id: number
  title: string
  description: string | null
  template_id: number | null
  thumbnail_url: string | null
  is_pinned: boolean
  is_archived: boolean
  last_opened_at: string
  created_at: string
  updated_at: string
}
```

```python
# Backend: Corresponding Pydantic model
from typing import Optional

class DiagramResponse(BaseModel):
    id: int
    owner_user_id: int
    title: str
    description: Optional[str]
    template_id: Optional[int]
    thumbnail_url: Optional[str]
    is_pinned: bool
    is_archived: bool
    last_opened_at: str
    created_at: str
    updated_at: str
```

### CSS Modules Component Pattern
```tsx
// RibbonButton.tsx
import { cn } from '@/lib/cn'
import styles from './RibbonButton.module.css'

export function RibbonButton({ icon: Icon, label, active, onClick }: RibbonButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(styles.button, active && styles.buttonActive)}
    >
      <Icon className={styles.icon} />
      <span>{label}</span>
    </button>
  );
}
```

```css
/* RibbonButton.module.css */
.button {
  display: flex;
  height: 54px;
  width: 54px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  font-size: 11px;
  color: var(--ink-black);
  background: transparent;
  border: 0;
  cursor: pointer;
}

.button:hover {
  background-color: var(--ribbon-hover);
}

.buttonActive {
  background-color: var(--ribbon-active);
}

.icon {
  height: 20px;
  width: 20px;
}
```

> Tokens used above (`--ink-black`, `--ribbon-hover`, `--ribbon-active`) are declared once on `:root` in [`frontend/app/globals.css`](frontend/app/globals.css). When a new component introduces a colour that isn't yet a token, add it to `globals.css` rather than hardcoding the hex in the `.module.css`.

### SWR Data Fetching Pattern
```tsx
import useSWR from 'swr'
import { fetcher } from '@/lib/fetcher'
import { DIAGRAM_ENDPOINTS } from '@/api/endpoints'

function RecentDiagramsList() {
  const { data, error, isLoading } = useSWR(DIAGRAM_ENDPOINTS.recent, fetcher)
  // ...
}
```

### Endpoint Constants Pattern
```typescript
// api/endpoints.ts
export const DIAGRAM_ENDPOINTS = {
  list: '/api/diagrams',
  recent: '/api/diagrams?sort=last_opened_at',
  detail: (id: number) => `/api/diagrams/${id}`,
  create: '/api/diagrams',
  update: (id: number) => `/api/diagrams/${id}`,
  delete: (id: number) => `/api/diagrams/${id}`,
  share:  (id: number) => `/api/diagrams/${id}/share`,
} as const
```

### Backend: Creating Endpoints
```python
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

@router.get("/diagrams", response_model=list[DiagramResponse])
async def list_diagrams(
    db: AsyncSession = Depends(get_db),
) -> list[DiagramResponse]:
    # Implementation
    pass
```

## Quality Checklist (Before Every Commit)
- [ ] All type/lint checks pass (frontend + backend)
- [ ] No files over 1000 lines (refactor to <800 if triggered)
- [ ] API responses match specifications exactly
- [ ] UI matches design requirements
- [ ] No hardcoded URLs (use `/api/...` relative paths)
- [ ] All functions/components properly typed (no `any`)
- [ ] All styles in CSS Modules (no inline styles for static values, no utility-class frameworks, no external font CDNs)
- [ ] Docs updated if architecture/routes/models changed

## Important Reminders
- **ALWAYS run type-check + lint after every change** — fix immediately, do NOT defer
- **ALWAYS use proper types** — TypeScript and Python type hints are non-negotiable
- **ALWAYS match the reference exactly** — precision is critical
- **ALWAYS update docs** when architecture, models, routes, or conventions change
- **ALWAYS use SWR for frontend API calls** — use `fetcher` and `mutationFetcher` from `lib/fetcher.ts`
- **ALWAYS centralize icons** — all SVGs live under `components/icons/` (default `index.tsx`, or grouped files re-exported via `index.tsx`)
- **ALWAYS use `<Image>` from `next/image`** for raster images and `src=`-referenced SVGs (template thumbnails, brand SVGs, raster stencil masters). Never write a raw `<img>` tag in a `.tsx` file — the `@next/next/no-img-element` lint fires on it and the eslint-disable suppression that previously masked it is banned (see section 7).
- **ALWAYS document endpoints comprehensively** — every endpoint needs `summary`, `description`, `responses`; every Pydantic field needs `Field(description=..., examples=[...])`
- **ALWAYS use CSS Modules** — one `.module.css` per component, pixel-exact values are fine and expected, shared tokens via `var(--token)` from `globals.css`
- **ALWAYS render timestamps in the user's local timezone** — backend stores UTC, the UI converts for display. Never show `Z` / `UTC` / `+00:00` in a user-visible label. Use `.toLocaleString()`, not `.toUTCString()`. See Development Guideline #10.
- **`/audit-feature` and `/qa` audit only what THIS window edited** by default. Widen via a `full-branch` / `branch-wide` / `all-files` keyword in the invocation, or via the main agent's own judgement on cross-cutting changes (announce the widening when you make that call). Pre-existing branch work the user did not author in this window is intentionally not flagged. See *End-of-Scope Verification Loop > Session scope*.
- **NEVER run `pnpm build` during development** — it breaks HMR
- **NEVER commit code with linting or type errors**
- **NEVER use `eslint-disable`, `@ts-ignore`, `@ts-expect-error`** or any error suppression comments — always fix the root cause
- **NEVER use `any` or skip type hints** without explicit justification
- **NEVER hardcode localhost URLs** — use relative paths (`/api/...`)
- **NEVER guess API structure** — always refer to specifications
- **NEVER use direct fetch() in frontend components** — SWR is mandatory
- **NEVER use inline styles** for static values — CSS Modules only (dynamic transforms / drag positions are the only exception)
- **NEVER reintroduce Tailwind or any other utility-class framework** — the project was deliberately moved off Tailwind onto CSS Modules
- **NEVER use external font CDNs at runtime** — local fonts / bundled fallback only
- **NEVER** modify next.config.mjs
- **NEVER** reduce line count by compacting code or reducing readability

## End-of-Scope Verification Loop (MANDATORY)

At the end of every project scope / task batch, run this full verification loop before declaring done:

### Scope baseline — `origin/main`, not local `main`

All gate-runners (`/audit-feature`, `/qa`, `qa-engineer`, `query-perf-reviewer` when standalone) compute their file scope via the shared helper [`.claude/lib/compute-qa-scope.sh`](.claude/lib/compute-qa-scope.sh), NOT via a literal `git diff main...HEAD`. The helper compares against `origin/main` (best-effort `git fetch` first) and matches GitHub's PR-diff view byte-for-byte. A literal `git diff main...HEAD` against a stale local `main` will over-report scope every time origin/main has commits the branch has merged in but local main has not.

The helper supports two modes:

- **`narrow`** (default) — branch-authored files only (`origin/main...HEAD`, three-dot). Matches what GitHub shows on the PR. Use this for the common case.
- **`widened`** — additionally includes files brought in by the most recent `Merge branch 'main'` commit on the branch. Surfaces three classes of joint-correctness bugs that `narrow` hides: post-merge compatibility regressions, schema/migration interleaving, and shared-atom drift.

`/qa` and `/audit-feature` auto-detect a recent main-merge and `AskUserQuestion`-prompt for the mode; widened defaults if the merge landed within 24 h. `/fix-coderabbit` is unaffected — CodeRabbit already scopes against `origin/main` on its side.

**See also:** [`~/.claude/plans/when-we-merge-main-hidden-liskov.md`](~/.claude/plans/when-we-merge-main-hidden-liskov.md) for the rationale + verification cases.

### Incremental scope — only re-audit / re-QA what changed since the last clean run

On top of the `origin/main` baseline, `/audit-feature` and `/qa` are **incremental**: each run only operates on files whose content hash has changed since the last successful marker write. This avoids re-spawning every audit subagent and every Playwright route on every iteration of a fix-and-verify loop.

How it works:

1. After a clean run, the marker (`.claude/.validated/audit-feature.json` or `qa.json`) records — in addition to `state_hash`, `ts`, `command`, and `head_sha` — a `validated_files` map of `<path> → git hash-object` for every file in the **full** branch scope at write time. Marker writer: [`.claude/lib/write-incremental-marker.sh`](.claude/lib/write-incremental-marker.sh).
2. On the next run, [`.claude/lib/compute-incremental-scope.sh <gate>`](.claude/lib/compute-incremental-scope.sh) intersects the full branch diff with files whose current `git hash-object` differs from the recorded snapshot — emitting only the actually-changed files. Missing or old-schema (no `validated_files`) markers fall back to full-branch scope automatically.
3. If the incremental scope is **empty** while the branch diff is non-empty, the gate short-circuits to its clean path: refresh the marker timestamp, skip subagent / Playwright spawns, report ready. The `qa-engineer`'s regression sweep across primary routes still runs as a safety net (see [`.claude/agents/qa-engineer.md`](.claude/agents/qa-engineer.md) Step 1).
4. The `PostToolUse(Write|Edit|MultiEdit)` invalidator deletes `frontend.json` / `backend.json` on file edits (those gates are project-wide — no incremental story) but **preserves** `audit-feature.json` / `qa.json`. The Stop hook's `state_hash` mismatch check still forces a re-run on any code edit; preserving the marker keeps the `validated_files` map available for incremental scoping.

This means: after `/audit-feature` and `/qa` both pass for a 50-file branch, a single-file fix triggers a re-run that audits/QAs only that one file (plus regression sweep). Without this, every fix-cycle re-checked all 50.

### Session scope (per-window) — default for `/audit-feature` and `/qa`

On top of the incremental marker layer, both gates default to **only the files THIS Claude window has edited in the current session**. After every successful `Write` / `Edit` / `MultiEdit`, the `record-session-touch` PostToolUse hook ([`.claude/hooks/record-session-touch.js`](.claude/hooks/record-session-touch.js)) appends the touched path to `.claude/.session-scope/<session_id>.json`. `/audit-feature` and `/qa` read that ledger via [`.claude/lib/compute-session-scope.sh`](.claude/lib/compute-session-scope.sh) and intersect it with the branch incremental scope. Files touched by other windows on the same branch — or pre-existing branch work the user did not author in this window — are **not** audited or re-tested, and the multi-agent fanout does not flag them.

**Widening to full-branch.** Two ways to switch:

1. **User keyword.** Include `full-branch`, `branch-wide`, `all-files`, `audit everything`, or `whole branch` in the slash-command invocation (e.g. `/audit-feature full-branch`, `/qa branch-wide`). Flips the scope to the legacy branch-wide incremental behaviour.
2. **Main-agent judgement.** When the change is cross-cutting (shared-atom edit whose consumers were not author-touched here, schema change with unaudited downstream rows, a recent `Merge branch 'main'` whose interleaving needs verification, or the user explicitly asks for a broader review), the main agent runs with `--full-branch` itself and **announces the widening in one sentence** before spawning agents.

**Empty session, dirty branch.** If the window has not edited anything but the branch is dirty from prior work, the default is to skip with a one-line note ("No files edited in this window; skipping audit of the N pre-existing branch files unrelated to this session.") and refresh the marker timestamp. The override path above still applies.

**Cleanup.** `compute-session-scope.sh` purges session ledgers whose `last_touched` is older than 7 days on every invocation. The folder is gitignored and capped by that TTL — no manual cleanup needed.

**Helper contract.** [`.claude/lib/compute-incremental-scope.sh`](.claude/lib/compute-incremental-scope.sh) `<gate>` now accepts `--session-scope` (force session intersect) and `--full-branch` (skip session intersect). With no flag, it auto-detects: if a session ledger exists for `$CLAUDE_SESSION_ID`, intersect; otherwise behave as before. The marker writer still snapshots the **full** branch into `validated_files` — session scoping narrows what is *audited*, not what is recorded as the post-run baseline, so a later widened run can still tell which branch files have shifted since.

### Steps

0. **Multi-agent static audit:** Run `/audit-feature` — spawns `reuse-scout`, `schema-guard`, `query-perf-reviewer`, `swr-invalidation-checker`, and `ui-fidelity-checker` in parallel against the helper-computed scope (`origin/main...HEAD` by default, widened on user opt-in). Address every HIGH finding; decide on every MEDIUM. Re-run until the audit is clean.
1. **Full lint + type-check pass:**
   ```bash
   cd frontend && pnpm type-check && pnpm lint
   cd backend && uv run mypy app && ../scripts/lint.sh
   ```
2. **Migration integrity:** If any models changed, run `pnpm reset` to verify migrations + seeds apply cleanly from scratch.
3. **Docs sweep:** If architecture, routes, or models changed, update `docs/ARCHITECTURE.md` and any other affected docs. If a shared atom changed, update `docs/COMMON_COMPONENTS.md`. If a reusable table changed, update `docs/SCHEMA_REUSE.md`.
4. **End-to-end functional QA:** Run `/qa` — spawns the `qa-engineer` agent against the running dev servers. It covers:
   - **Backend functional check:** exercises every touched endpoint with realistic payloads (full CRUD lifecycle + 404/422/409 error paths) and verifies OpenAPI docs.
   - **Frontend ↔ Backend contract:** field-by-field comparison of every Pydantic response model against its TypeScript counterpart.
   - **UI golden path + edge cases:** uses the Playwright MCP to drive every affected route (real data renders, primary interactions work, empty / loading / error states render, console clean).
   - **Regression sweep:** revisits the primary surfaces (`/`, `/recent`, `/shared`, `/favourites`, `/templates`, `/edit/<id>`) so a fix to one route doesn't silently break another.
   - **Date/time display:** confirms no `Z` / `UTC` / `+00:00` leaks into user-visible labels.

Do NOT declare the scope complete until `/qa` returns `✅ READY TO SHIP`. If it returns `❌ NOT READY TO SHIP`, fix the blockers and re-run the full loop from step 0.

**Background hygiene:** Steps 1, 2, and 4 each launch long-running work — `pnpm type-check`, `pnpm reset`, the `qa-engineer` agent, plus possibly `./run.sh --dev` if Step 4 has to bring the servers up itself. Each of those follows the *Long-Running Processes* protocol: backgrounded, tracked in the in-flight registry, surfaced in the per-turn `## In-flight` block. Before declaring the loop complete, confirm the registry is empty (no orphaned backgrounded bashes / agents) — the `Stop` hook will warn if any are still alive.

**Marker-backed enforcement (NEW).** The Stop hook in `.claude/settings.json` now physically **blocks** the turn (`decision: block`) when any of these markers are missing or stale relative to the current `git status`:

| Marker | Blocking? | What "stale" means |
|---|---|---|
| `.claude/.validated/frontend.json` | **Hard-block** | A file under `frontend/` was edited after the last successful `pnpm type-check && pnpm lint`. |
| `.claude/.validated/backend.json` | **Hard-block** | A file under `backend/` was edited after the last successful `uv run mypy app && ../scripts/lint.sh`. |
| `.claude/.validated/audit-feature.json` | **Hard-block** | Any code edit (frontend or backend) has occurred since the last clean `/audit-feature` run. |
| `.claude/.validated/qa.json` | **Advisory only** | Any code edit has occurred since the last `✅ READY TO SHIP` from `/qa`. The Stop hook warns but does NOT block. |

**`/qa` is now main-agent-discretion.** The Stop hook surfaces a one-line warning when `qa.json` is stale, but does NOT block the turn. The main agent decides when running `/qa` is worth it:

- **Run `/qa`** for feature-scale changes: a new route, a new endpoint cluster, a new component family, a schema-touching change, or any change that touches >5 files in `frontend/views/` or `backend/app/routers/`.
- **Skip `/qa`** for small fixes: single-file CSS tweaks, single-line logic changes, typo / copy edits, doc-only edits, isolated bug fixes.

When the hard-block fires, the hook injects a `reason` listing the missing gates back into the model context — the agent **runs them in the same turn** rather than asking the user. Markers are written automatically by the PostToolUse(Bash) hook after a successful gate command, and invalidated automatically by the PostToolUse(Write|Edit|MultiEdit) hook when the touched file is under `frontend/` or `backend/`.

The three hard gates (frontend, backend, audit-feature) physically can't be skipped on a code change. `/qa` is the main agent's call.

**Storage profile.** The `.claude/.validated/` folder is gitignored and capped at **4** small JSON markers (~320 bytes each: `state_hash` 64 chars + `ts` 24 chars + `command` ≤ 200 chars + JSON overhead), giving an absolute ceiling of ~**1.3 KB**. Markers are **overwritten** by `write-validation-marker.js` on each successful gate run and **deleted** by `invalidate-validation-marker.js` on any frontend/backend edit — never appended. The Stop hook reads them, never writes. The folder is self-managing; no periodic cleanup is required. Stale markers from a previous session automatically invalidate themselves once `git status` diverges from the recorded `state_hash` — the Stop hook treats a mismatched hash as a missing marker and blocks for a re-run.

### Multi-window concurrency

Multiple Claude windows can be open against the same repo at the same time. The validation markers under `.claude/.validated/` are filesystem-shared across all of them — that's why a clean type-check in Window A satisfies Window B's Stop hook automatically. But naively, two windows on the same dirty branch would each Stop-block, each spawn `/audit-feature` (5 sub-agents apiece → 10), each drive Playwright via `/qa`, etc. To prevent that:

- **Session-identified locks.** `.claude/lib/session-lock.sh` provides `acquire` / `release` / `status` subcommands. Each gate (`audit-feature`, `qa`, `frontend`, `backend`, plus `cr-fixer:<file-hash>` per CodeRabbit fixer) takes a lock with a TTL (15 min for audit-feature, 30 min for qa, 3 min for fe/be, 10 min for cr-fixer). The lock is a directory under `.claude/.validated/<gate>.lock/` with an `owner` file `<session_id>|<unix_ts>|<pid>|<note>`; atomic `mkdir` for race-free acquire.
- **TTL auto-steal.** A crashed window can't deadlock the gate — the next acquire after TTL expiry just steals the lock and logs a `stole stale lock` notice on stderr.
- **`/audit-feature` and `/qa`** acquire their gate's lock at Step 0; if it's held by another session, they print a one-line deferral and exit cleanly with no sub-agent fanout. Release happens via a `trap … EXIT` so success / failure / timeout all release.
- **CodeRabbit dispatcher** acquires a per-file `cr-fixer:<file-sha1-12>` lock before spawning each fixer instance. A duplicate paste in another window skips the file with a clear "deferring to other window" note. The fixer releases on its own exit (any reason) via its final tool call.
- **Stop hook downgrades.** Before emitting a hard-block, the Stop hook consults two signals:
  1. **Live lock held by another session** → downgrade to advisory ("Window `<sid>`, started <age>s ago, is running this gate; deferring").
  2. **Marker `written_by_session` field** — set by `write-validation-marker.js` / `write-incremental-marker.sh` with the session id of the writer. If a *different* session wrote the marker within the last **60 s**, the Stop hook treats this as a near-duplicate Stop and downgrades. After 60 s any stale gate re-blocks normally.
- **Session id resolution.** Hooks read `session_id` from their stdin JSON; shell scripts fall back to `${CLAUDE_SESSION_ID:-$$}`. An empty session id means "anonymous" — the downgrade logic treats anonymous-vs-anonymous as same-session (safe; never downgrades) so legacy markers from a pre-this-rule session keep blocking until refreshed.
- **What this does NOT do.** It does not silence the PostToolUse advisory hooks (no token cost — they're just reminders). It does not serialize cross-window file edits (the harness's `Edit` `old_string` guard already catches stale matches). It does not introduce a daemon — everything is filesystem + TTL.

## Attribution Policy (STRICTLY ENFORCED)
- **NEVER** include any mention of Claude, AI, or AI-assisted generation in commit messages, PR descriptions, code comments, or any output visible in the repository
- **NEVER** add `Co-Authored-By` lines referencing Claude or any AI
- **NEVER** include "Generated with Claude Code" or similar attribution badges in PRs, commits, or docs
- All work must appear as if written entirely by the human developer — no AI fingerprints anywhere
