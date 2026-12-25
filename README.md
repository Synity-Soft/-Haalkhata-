<p align="center">
  <img src="docs/logo.png" alt="হালখাতা (Haalkhata) Logo" width="210" />
</p>

<h1 align="center">হালখাতা (Haalkhata)</h1>
<h3 align="center">AI-Powered Grocery Retail Management, Demand Forecasting &amp; Dhaka Pilot Starter Platform</h3>

<p align="center">
  <em>Helping small and medium grocery shopkeepers in Bangladesh move from paper ledgers to data-driven inventory, FEFO sales, and smart restocking.</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Frontend-React_18_%7C_TypeScript_%7C_Vite-3178C6?style=flat-square" alt="Frontend Stack" />
  <img src="https://img.shields.io/badge/Backend-FastAPI_%7C_SQLAlchemy_2.0_%7C_SQLite-009688?style=flat-square" alt="Backend Stack" />
  <img src="https://img.shields.io/badge/ML-scikit--learn_HistGradientBoosting-F7931E?style=flat-square" alt="Machine Learning" />
  <img src="https://img.shields.io/badge/AI_Agent-Google_Gemini_%2B_MCP-8E75C2?style=flat-square" alt="Gemini and MCP" />
  <img src="https://img.shields.io/badge/License-MIT-green?style=flat-square" alt="License MIT" />
</p>

<p align="center">
  <a href="#problem--solution">Problem &amp; Solution</a> •
  <a href="#two-shopkeeper-journeys">Two Shopkeeper Journeys</a> •
  <a href="#dhaka-city-pilot--eight-zones">Dhaka 8-Zone Pilot</a> •
  <a href="#key-features--status">Features &amp; Status</a> •
  <a href="#architecture-overview">Architecture</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="./PROJECT_README.md">Full Team Docs</a>
</p>

---

## Overview

**Haalkhata (হালখাতা)** is a bilingual (**Bangla & English**) retail management and intelligence platform designed specifically for **grocery shopkeepers** and **grocery distributors**. Instead of stopping at basic CRUD tables, Haalkhata connects point-of-sale transactions, batch-level FEFO (*First Expired, First Out*) stock deduction, live demand forecasting, explainable reorder suggestions, and an authenticated AI Copilot backed by the Model Context Protocol (MCP).

> For complete developer setup, API endpoints, database schema notes, and architecture details, see **[PROJECT_README.md](./PROJECT_README.md)**.

---

## Problem & Solution

| Retail Pain Point | Haalkhata Approach |
|---|---|
| **Manual paper bookkeeping** makes daily sales, COGS, and profit unclear | Centralized SQLite sales ledger with real-time Dashboard KPIs and continuous daily sales trends |
| **Expired & spoiled stock** wipes out thin grocery margins | Batch-level expiry tracking, automatic FEFO deduction on sale, and zero-discount quarantine alerts for expired items |
| **Stockouts & overstocking** from guesswork purchasing | Live 7-day & 30-day demand forecasting (`HistGradientBoostingRegressor` + statistical fallback) with explainable reorder quantities |
| **Cold-start uncertainty** when opening a new neighborhood grocery store | Dhaka 8-Zone Pilot registration collecting location, market environment, store size, refrigeration, and startup budget *(Starter recommendation engine in Phase 3 Step 2)* |
| **Unfriendly tools for local grocers** | Bilingual Bangla/English UI, multi-branch JWT security, and a grounded Bengali/English AI Business Copilot |

---

## Two Shopkeeper Journeys

Haalkhata supports two distinct onboarding paths that both converge onto the **same core platform** (shared SQLite schema, inventory, POS sales, dashboard, expiry tracking, and forecasting):

1. **Existing Shopkeeper** (*"আমার আগে থেকেই মুদি দোকান আছে"*)
   - Already operates a grocery store and needs digital stock, expiry, sales, and restock management.
   - Registers store metadata without being forced into a startup budget, then onboards real products and opening batches directly into the live platform.
2. **New Shopkeeper** (*"আমি নতুন মুদি দোকান শুরু করছি"*)
   - Planning or launching a new store with no existing inventory or sales history.
   - Captures Dhaka Pilot zone, neighbourhood, market environment (`area_type`), shop scale (`business_size`), refrigeration availability, and startup budget (`BDT`) during registration to power the upcoming **Smart Shop Starter Engine** (Phase 3 Step 2).

---

## Dhaka City Pilot — Eight Zones

Haalkhata's initial pilot segments Dhaka into **eight product-level geographic zones** (distinct from official administrative boundaries), kept strictly separate from **market environment (`area_type`)** and **shop size (`business_size`)**:

| Zone ID | Zone Name | Included Pilot Areas |
|---|---|---|
| `DHA-01` | Central Dhaka | Dhanmondi, Kalabagan, New Market |
| `DHA-02` | North Dhaka | Uttara, Airport, Khilkhet |
| `DHA-03` | Gulshan Zone | Gulshan, Banani, Baridhara |
| `DHA-04` | Mirpur Zone | Mirpur 1–14, Pallabi |
| `DHA-05` | Old Dhaka | Chawkbazar, Lalbagh, Bangshal |
| `DHA-06` | Mohammadpur Zone | Mohammadpur, Adabor |
| `DHA-07` | East Dhaka | Badda, Rampura, Aftabnagar |
| `DHA-08` | South-East Dhaka | Jatrabari, Demra, Shyampur |

*(Note: The repository's 200-outlet benchmark dataset is **synthetic** and does not yet include verified real-world demand statistics broken down across these eight Dhaka zones.)*

---

## Key Features & Status

| Capability | Status | Details |
|---|---|---|
| **Multi-Branch Auth & Tenant Isolation** | Implemented | Argon2id password hashing, 24h PyJWT auth, strict `verify_outlet_access` boundary |
| **Two-Journey Registration & Dhaka Zones** | Implemented | `Existing` vs `New` shopkeeper onboarding, 8 validated Dhaka zones, 9 `area_type`s, conditional startup budget |
| **Inventory, Batches & Atomic FEFO Sales** | Implemented | SQLite source of truth, unexpired batch FEFO deduction, oversell protection, idempotent retries |
| **Demand Forecasting & Reorder Rules** | Implemented | Live SQLite `ml_hgb` (when >=14d span & >=3 active days) + labelled EWMA fallback + explainable reorder quantities |
| **Dashboard Analytics & Expiry Audit** | Implemented | Live revenue, COGS profit, cash sales, top SKUs, 7-day trend, upcoming vs expired quarantine separation |
| **Bilingual AI Copilot (Gemini + MCP)** | Implemented | `google-genai` tool calling over 6 read-only (`PRAGMA query_only = ON`) MCP tools + deterministic fallback |
| **Credit Khata, Discounts, Festivals, Shop Network, Voice & Distributor Tabs** | Client-Only / Mock | Functional UI prototypes backed by browser Dexie / localStorage / static demo data |
| **Smart Shop Starter & Bulk Existing-Stock Import** | Planned (Phase 3 Steps 2–3) | Cold-start assortment allocator & existing-shop bulk onboarding |

---

## Technology Stack

- **Frontend:** React 18, TypeScript, Vite 5, Tailwind CSS, Recharts, Dexie (IndexedDB offline cache)
- **Backend:** FastAPI, Uvicorn, Pydantic v2, SQLAlchemy 2.0, SQLite (WAL mode)
- **Security:** `argon2-cffi` (Argon2id), PyJWT, HTTP Bearer RBAC
- **AI & Agent Protocol:** Google Gemini (`google-genai`), Model Context Protocol (`mcp` 2.3.0)
- **Machine Learning:** `scikit-learn 1.5.1` (`HistGradientBoostingRegressor`), `joblib`, `numpy`, `pandas`

---

## Architecture Overview

```mermaid
flowchart LR
    Frontend["React 18 + Vite PWA\n(frontend/)"] -- "REST + JWT Bearer" --> Backend["FastAPI Backend\n(backend/main.py :8000)"]
    Backend -- "Read/Write Transactions\n(FEFO Sales, Inventory, Auth)" --> SQLite[("SQLite WAL\nbazarbondhu.db")]
    Backend -- "Forecast & Reorder" --> ML["scikit-learn HGB Models\n+ Statistical Fallback"]
    Backend -- "Gemini Function Calling" --> MCP["MCP Server (:8001 / In-Process)\n6 Read-Only Tools"]
    MCP -- "PRAGMA query_only = ON" --> SQLite
```

---

## Current Implementation Status & Dataset Disclosure

- **Completed:** Phase 1 (Runtime Stabilization), Phase 2 (Core Business Workflow Integration), and Phase 3 Step 1 (Two-Journey Registration & Dhaka Pilot Location Architecture). See [PHASE_2_INTEGRATION_REPORT.md](./PHASE_2_INTEGRATION_REPORT.md) and [PHASE_3_STEP_1_FINAL_VERIFICATION_REPORT.md](./PHASE_3_STEP_1_FINAL_VERIFICATION_REPORT.md).
- **In Progress / Upcoming:** Phase 3 Step 2 (Smart Shop Starter Engine), Step 3 (Existing Shop Setup), Step 4 (Integration & End-to-End Testing).
- **Synthetic Benchmark Dataset Disclosure:** Reference retail data in `DataSets/` (`200` outlets, `260` products, `834,819` CSV sales lines; `246,534` seeded into `bazarbondhu.db`) is **100% synthetic** (`random seed 20261116` — see [DataSets/README.md](./DataSets/README.md)) and is used purely as a development/simulation corpus, not real-world merchant or market-survey telemetry.

---

## Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/Synity-Soft/-Haalkhata-.git
cd -Haalkhata-

# 2. Configure environment variables (never commit .env)
cp .env.example .env

# 3. Start Unified FastAPI Backend (from repo root)
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export JWT_SECRET_KEY="replace-with-a-random-32-char-secret-key"
python3 -m uvicorn backend.main:app --host 127.0.0.1 --port 8000

# 4. Start React Frontend (in a second terminal)
cd frontend
npm install
npm run dev
```

- **Frontend:** [http://localhost:5173/](http://localhost:5173/)
- **Backend Swagger Docs:** [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)
- **Demo Account:** Username `owner` / Password `password123` (seeded demo store `OUT-DEMO-OWNER`)

See **[PROJECT_README.md](./PROJECT_README.md)** for full test commands, optional standalone MCP server startup (`mcp_server/`), and troubleshooting notes.

---

## Roadmap

- **Phase 3 Step 2:** Cold-Start Smart Shop Starter Engine (cohort product ranking, budget-aware allocation, shelf-life & refrigeration safety).
- **Phase 3 Step 3:** Bulk existing-shopkeeper catalog & batch onboarding workflow.
- **Phase 3 Step 4:** Full integration and automated/browser verification across both onboarding journeys.
- **Future Enhancements:** Backend persistence for customer credit (`বাকির খাতা`), live distributor/wholesale ordering APIs, SMS gateway integration, and empirical recalibration with real shop data.

---

## Team & Contributors

Developed by **Synity Soft** contributors recorded in this repository:
- **Md Shahriar Rahman** (`shahriarrahman027` / `Md Shahriar Rahman`)
- **Md. Seam Talukder**
- **Safin Khan**

---

## License & Documentation Index

- Licensed under the [MIT License](./LICENSE).
- Internal Team Guide: [PROJECT_README.md](./PROJECT_README.md)
- Phase Reports: [Phase 1](./PHASE_1_STABILIZATION_REPORT.md) • [Phase 2](./PHASE_2_INTEGRATION_REPORT.md) • [Cold-Start Audit](./COLD_START_RECOMMENDATION_AUDIT.md) • [Phase 3 Step 1](./PHASE_3_STEP_1_REPORT.md) • [Step 1 Verification](./PHASE_3_STEP_1_FINAL_VERIFICATION_REPORT.md)
- Subsystems: [MCP Server README](./mcp_server/README.md) • [Dataset README](./DataSets/README.md) • [Architecture Report](./docs/PROJECT_ARCHITECTURE_AND_DEMO_REPORT.md)
