# SignalDesk

**SignalDesk** is an autonomous, evidence-grounded B2B pipeline engine. It monitors public career pages for companies actively hiring into roles that match your Ideal Customer Profile (ICP), verifies signals from public evidence, scores fit using transparent formulas, and drafts hyper-personalized, grounded outreach. 

Every draft waits in a keyboard-first review queue—**SignalDesk never sends emails autonomously**. A Gmail draft is created only after explicit human approval.

---

## ⚡ Highlights

- **Ground-Truth Signals**: Direct ingestion from Greenhouse, Lever, Ashby, and company careers pages. No synthetic intent or guessed data.
- **Human-in-the-Loop Safeguard**: Strict no-send architecture. The system drafts; you approve.
- **Zero-Setup Local Mode**: Runs full PostgreSQL inside the Node.js process using [PGlite](https://pglite.dev). No Docker, cloud credentials, or external database required to develop or test.
- **Postgres RLS Security**: Database-enforced workspace tenant isolation via PostgreSQL Row-Level Security (`authenticated` role + JWT claims).
- **Idempotent Queue Pipeline**: Stage-isolated worker queues built on PGMQ with automatic retries, backoff, and dead-letter queues (DLQ).
- **Ultra-Smooth Monochrome UI**: Built with shadcn/ui, Radix primitives, Geist typography, frosted glass headers, and liquid monochrome chroma hover transitions.

---

## 🚀 Quick Start (Local Mode, Zero Setup)

### Prerequisites
- **Node.js** ≥ 22.18
- **pnpm** ≥ 10 (`corepack enable pnpm`)

### 1. Clone & Install
```bash
git clone <repo-url> signaldesk
cd signaldesk
pnpm install
```

### 2. Environment Setup
```bash
cp .env.example .env.local
```
Generate and set a secure session secret in `.env.local`:
```bash
openssl rand -base64 48
```
Paste the output as `SESSION_SECRET` in `.env.local`.

### 3. Start Development Server
```bash
pnpm dev
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser and click **Continue as dev user**.

> **How Local Mode Works:** In local mode (`DATABASE_URL="pglite://.data/pglite"`), SignalDesk runs embedded Postgres on disk in `.data/pglite`. On boot, it automatically applies Drizzle migrations, bootstraps default ICP settings, and sets up a development workspace.

---

## 📖 How to Use SignalDesk Well

To extract the highest value from SignalDesk, follow this step-by-step workflow:

### Step 1: Define Your ICP & Seller Profile (`/settings`)
Before adding boards, establish your baseline criteria:
1. **Seller Profile (`/settings#seller`)**: Enter your offer, sender name, value proposition, and physical mailing address (required for CAN-SPAM compliance).
2. **ICP Rules (`/settings#icp`)**:
   - **Role Families**: Define target positions (e.g., `VP Engineering`, `Head of Growth`, `Lead Data Scientist`).
   - **Keywords**: Specific terms that signal buyer pain (e.g., `kubernetes`, `migration`, `soc2`, `outbound`).
   - **Negative Excludes**: Exclude non-target roles (e.g., `intern`, `contractor`, `junior`, `recruiter`).

### Step 2: Add Careers Pages to Watch (`/boards`)
1. Navigate to **Boards** (`G B`).
2. Paste public careers URLs into the **Add careers pages** input (up to 25 at once):
   - Direct board links: `boards.greenhouse.io/company`, `jobs.lever.co/company`, `jobs.ashbyhq.com/company`.
   - Careers website URLs: `https://company.com/careers` (SignalDesk detects embedded ATS boards live).
3. Review the live preview: verify open roles and matched ICP signals before saving.
4. Confirm company domain and name.

### Step 3: Run the Pipeline & Monitor Signals (`/runs` & `/signals`)
- **Automatic Polling**: Boards are automatically polled every 6 hours.
- **Instant Execution**: Click **Run pipeline now** in the top bar or header at any time to trigger an immediate ingestion pass with live toast progress.
- **Telemetry (`/runs`)**: Inspect queue depths, per-stage latency, failure logs, and dead-letter queues. Retry failed jobs with one click.
- **Signals Feed (`/signals`)**: Browse detected postings that matched your ICP within the past 45 days.

### Step 4: Review & Deliver Drafts (`/review`)
1. Navigate to **Review** (`G R`).
2. Use keyboard-first triage:
   - Inspect the job posting snippet, company context, and grounded reasoning.
   - Read the proposed short email draft.
   - **Approve**: Syncs draft directly into your connected Gmail account as a draft.
   - **Reject**: Dismisses the signal and logs training feedback.

### Step 5: Track Conversion & Outcomes (`/overview` & `/outcomes`)
- View full-funnel conversion from detected signals to booked meetings on the **Overview** dashboard.
- Monitor reply rates and meeting performance on **Outcomes**.

---

## ⌨️ Power-User Navigation & Shortcuts

SignalDesk is designed for rapid, mouse-free workflows:

| Shortcut | Destination | Description |
| :--- | :--- | :--- |
| `⌘ K` or `Ctrl+K` | **Command Palette** | Search pages, run actions, or jump anywhere |
| `G` then `O` | **Overview** | High-level metrics, funnel, and priority actions |
| `G` then `B` | **Boards** | Watched career pages and polling health |
| `G` then `S` | **Signals** | Detected hiring signals matching ICP |
| `G` then `R` | **Review** | Human-in-the-loop email review queue |
| `G` then `A` | **Accounts** | Discovered target companies and contacts |
| `G` then `U` | **Runs** | Pipeline execution telemetry and queues |
| `G` then `C` | **Outcomes** | Campaign performance and conversion metrics |
| `G` then `M` | **Metrics** | Deep-dive telemetry |
| `G` then `E` | **Evals** | Benchmark accuracy of AI qualification models |
| `G` then `,` | **Settings** | ICP rules, seller profile, and integrations |

---

## 🏗️ Architecture & Pipeline Lifecycle

```mermaid
flowchart TD
    A["Public Job Board\n(Greenhouse / Lever / Ashby)"] -->|Poll ATS API| B["1. Ingestion\n(poll_board)"]
    B -->|Filter: Title, Age < 45d| C["2. Pre-filter\n(detect_signals)"]
    C -->|Queue Signal| D["3. AI Qualifier\n(qualify_posting)"]
    D -->|Fetch Verified Domain| E["4. Research & Claims\n(fetch_website + verify_claims)"]
    E -->|Transparent Weights| F["5. Scoring\n(score_company)"]
    F -->|Grounded Context| G["6. Email Drafting\n(draft_email)"]
    G --> H["7. Human Review Queue\n(/review)"]
    H -->|Human Approves| I["Gmail Drafts API\n(Draft Created Only)"]
    H -->|Human Rejects| J["Dismissed & Logged"]
```

### Security & Data Guarantees
- **Row-Level Security (RLS)**: User operations execute via `asUser()`, enforcing `auth.uid()` claims. Tenant data cannot bleed across workspaces.
- **Append-Only Audit Logs**: The `audit_logs` table disallows `UPDATE`, `DELETE`, and `TRUNCATE` at the database trigger level.
- **Idempotency**: All ingestion and queue jobs use unique deterministic keys `(board, external_id)`. Re-polling updates existing records, flags closed postings, and produces zero duplicates.
- **Robust HTTP Layer**: Every outbound API request goes through `lib/http.ts`, providing jittered exponential backoff, rate-limit recognition (`Retry-After`), and secret redaction.

---

## 🎨 Design System

SignalDesk implements a strict, elegant **monochrome design language**:
- **Palette**: Defined purely in `app/globals.css` with `--ink` (pure black) and `--paper` (pure white). Every shade of grey is a mathematical `color-mix()` between the two. All arbitrary color utilities are disabled at compile time.
- **Chroma Transitions**: High-performance liquid monochrome sweeps (`.chroma-text-animate-parent` and `.chroma-text-out-animate`) that react to cursor hover with smooth directional arrow animation.
- **Typography**: Geist Sans for clean interface prose, paired with Geist Mono for tabular numeric data (`.num`).
- **Surface Elevation**: Frosted glass panels (`.glass-panel`, `.glass-header`), delicate borders, and smooth micro-interactions.

---

## ☁️ Production Deployment (Supabase Mode)

To deploy SignalDesk to production with Supabase:

1. Create a Supabase project at [supabase.com](https://supabase.com).
2. Configure environment variables:
   ```env
   DATABASE_URL="postgres://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres?sslmode=require"
   WORKER_HMAC_SECRET="<generate-random-secret>"
   ALLOWED_EMAILS="you@company.com,team@company.com"
   NEXT_PUBLIC_SUPABASE_URL="https://[ref].supabase.co"
   NEXT_PUBLIC_SUPABASE_ANON_KEY="<your-anon-key>"
   SUPABASE_SERVICE_ROLE_KEY="<your-service-role-key>"
   ```
3. Set up the production worker by applying `supabase/cron.sql` in the Supabase SQL Editor. Supabase Cron will trigger `POST /api/worker/tick` every minute using HMAC-SHA256 request signing.
4. Deploy to Vercel or any Node.js container host (`node >= 22.18`).

---

## 🛠️ CLI & Scripts Reference

| Command | Description |
| :--- | :--- |
| `pnpm dev` | Start Next.js development server with Turbopack |
| `pnpm build` | Build optimized production bundle |
| `pnpm start` | Start production server |
| `pnpm typecheck` | Run Next.js typegen and TypeScript compiler checks |
| `pnpm lint` | Run ESLint across codebase |
| `pnpm test` | Run Vitest unit tests (RLS, env, monochrome, pipeline) |
| `pnpm test:build` | Validate production build against CSS color rules and secret leaks |
| `pnpm e2e` | Run Playwright end-to-end tests with accessibility audit (`axe`) |
| `pnpm verify` | Full CI verification suite (`lint` → `typecheck` → `test` → `build` → `e2e`) |
| `pnpm db:generate` | Generate database migrations from Drizzle schema |
| `pnpm db:migrate` | Apply database migrations to current database |
| `pnpm db:seed` | Seed default ICP settings and development records |
| `pnpm db:reset` | Reset and reinitialize local PGlite database |
| `pnpm acceptance:m2` | Run Milestone 2 ingestion acceptance test against live ATS boards |
| `pnpm worker` | Run local scheduled worker tick runner |

---

## 📄 License

Private and proprietary. Built for precision outbound engineering.
