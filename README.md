# Pharmez Backend — Multi-Pharmacy Management System & AI Platform

A production-oriented **NestJS + MongoDB** REST & WebSocket backend powering the **Pharmez** multi-pharmacy marketplace and management platform — supporting Customers, Pharmacies, Pharmacists, Delivery Agents, Support Agents, and Platform Administrators, along with an integrated **Google Gemini AI** (and optional local **Ollama**) platform.

---

## Key Features

- **Multi-Role Authentication & RBAC:** JWT access/refresh tokens via HttpOnly cookies & Bearer auth, Argon2 password hashing, role-based & permission-based guards, and pharmacy tenant isolation (`PharmacyTenantGuard`).
- **Multi-Pharmacy Marketplace Core:**
  - Medicine catalog, brands, categories, and slug-based detail lookup.
  - Per-pharmacy inventory management, batch/expiry tracking, low-stock alerts, and inventory movement logs.
  - Multi-item cart, checkout, coupons, offers, order lifecycle & status history, and payment webhook support.
  - Prescription uploads with private storage and pharmacist verification workflow.
  - Delivery agent assignment and order fulfillment tracking.
  - Customer reviews, complaints, support tickets, real-time Socket.IO chat & notifications, and audit logs.
- **Integrated AI Platform (`src/ai/`):**
  - **Conversational AI:** Role-aware chat (`customer`, `pharmacy`, `admin`) in Arabic, Egyptian Arabic (`ar-EG`), and English with streaming SSE, rolling summaries, and feedback.
  - **Secure Function Calling (`AiToolsService`):** Read-only grounded backend tools (medicine search, order tracking, nearby pharmacies, low-stock/expiring inventory, sales & platform analytics) with strict RBAC and tenant ownership checks.
  - **Smart Medicine Search:** Natural-language query parsing grounded in real MongoDB catalog & inventory records.
  - **Prescription AI Workspace:** Multimodal image/PDF draft extraction with mandatory qualified pharmacist human-in-the-loop review (`needs_review` → `approved_by_pharmacist` / `rejected_by_pharmacist` / `clarification_requested`).
  - **Voice AI:** Push-to-talk audio transcription + optional TTS, and Gemini Live ephemeral token session management (permanent API key never leaves the backend).
  - **Analytics, Content, Support & RAG Knowledge Base:** Grounded executive reports, factual product description drafting, ticket classification/summarization, and knowledge-base retrieval with citations.
  - **Governance:** Per-user/pharmacy/admin daily quotas (`AiQuotaGuard`), prompt-injection guard & log redaction (`AiPromptGuardService`), correlation IDs, usage logs, and AI audit logs.
- **Optional Local Ollama Provider:** Configurable `AI_PROVIDER=ollama` support for local `pharmez-ai` inference (`docs/OLLAMA_INTEGRATION.md`).
- **Swagger / OpenAPI Documentation:** Interactive API docs at `/api/v1/docs`.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Runtime & Framework** | Node.js LTS, NestJS 12, TypeScript (strict) |
| **Database** | MongoDB, Mongoose 9 |
| **AI SDK & Providers** | `@google/genai` (Google Gemini Developer API), Local Ollama (`/api/chat`) |
| **Real-Time** | Socket.IO (`@nestjs/platform-socket.io`) |
| **Security & Validation** | Helmet, Argon2, JWT, `cookie-parser`, `class-validator`, `@nestjs/throttler` |
| **API Docs** | Swagger / OpenAPI (`@nestjs/swagger`) |
| **Testing & Linting** | Jest 30, Supertest, `oxlint`, Prettier |

---

## Project Structure

```text
src/
├── ai/                         # Complete Gemini & Ollama AI Platform
│   ├── analytics/              # Grounded pharmacy & platform AI reports
│   ├── audit/                  # AI security & tool-access audit logs
│   ├── chat/                   # Role-aware chat, streaming SSE & history
│   ├── common/                 # AiQuotaGuard, correlation interceptor
│   ├── config/                 # Startup-validated AI config & model registry
│   ├── content/                # Factual Arabic/English product content drafts
│   ├── core/                   # GeminiProviderService, OllamaProviderService, AiPromptGuardService
│   ├── feedback/               # Message thumbs-up/down feedback
│   ├── interfaces/             # Shared AI TypeScript interfaces
│   ├── knowledge/              # Approved FAQ/policy RAG documents & chunks
│   ├── prescriptions/          # Multimodal Rx draft extraction & pharmacist review
│   ├── schemas/                # 11 AI Mongoose schemas
│   ├── search/                 # Natural-language grounded medicine search
│   ├── support/                # Complaint classification & ticket summarization
│   ├── tests/                  # AI provider, security & Ollama unit tests
│   ├── tools/                  # RBAC-enforced backend function-calling tools
│   ├── usage/                  # Token/audio/request metering & feature settings
│   └── voice/                  # Push-to-talk & Gemini Live ephemeral sessions
├── common/                     # Global decorators (@Auth, @User), guards, filters, interceptors
├── config/                     # App configuration loader & validation
├── DB/                         # Mongoose models, repositories & transaction service
├── modules/                    # Business domain modules
│   ├── auth/                   # Login, register, refresh, logout, profile
│   ├── users/                  # User accounts & profiles
│   ├── roles/ & privileges/    # RBAC roles & permissions
│   ├── pharmacies/             # Pharmacy profiles, branches & approval requests
│   ├── pharmacy-staff/         # Branch pharmacist assignments
│   ├── medicines/              # Global medicine catalog, brands & categories
│   ├── inventory/              # Pharmacy stock, batches & inventory movements
│   ├── carts/ & orders/        # Cart, checkout, order lifecycle & status history
│   ├── payments/               # Payment processing & webhook verification
│   ├── prescriptions/          # Prescription records & verification
│   ├── delivery/               # Delivery agent assignments & tracking
│   ├── chats/ & messages/      # Real-time Socket.IO messaging
│   ├── notifications/          # In-app & outbox notifications
│   ├── offers/ & coupons/      # Promotions & discount codes
│   ├── reviews/, complaints/ & tickets/
│   ├── reports/ & admin/       # Reporting & admin management
│   └── uploads/                # Private file upload & signed access
├── seed/                       # Database seeder (users, pharmacies, medicines, inventory)
├── app.module.ts
└── main.ts                     # Bootstrap, CORS, Helmet, Swagger (/api/v1/docs)
```

---

## Prerequisites

- **Node.js** (LTS v20+ recommended)
- **npm**
- **MongoDB** (local instance or MongoDB Atlas URI)
- **Google Gemini API Key** (from Google AI Studio) for live Gemini AI features (optional — falls back to safe mock mode if omitted)
- *(Optional)* **Ollama** running locally if using `AI_PROVIDER=ollama` (see `docs/OLLAMA_INTEGRATION.md`)

---

## Getting Started

### 1. Clone & Install Dependencies

```bash
git clone <your-backend-repo-url>
cd pharmez-backend
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

Key environment variables:

```env
NODE_ENV=development
PORT=4000
MONGODB_URI=mongodb://127.0.0.1:27017/pharmez_dev

JWT_ACCESS_SECRET=replace-with-32-char-min-access-secret
JWT_REFRESH_SECRET=replace-with-32-char-min-refresh-secret
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d

FRONTEND_URL=http://localhost:3000
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000

# Gemini AI Configuration
GEMINI_API_KEY=your-gemini-api-key
GEMINI_CHAT_MODEL=gemini-3.8-flash
GEMINI_REASONING_MODEL=gemini-3.8-flash
GEMINI_MULTIMODAL_MODEL=gemini-3.8-flash
GEMINI_LIVE_MODEL=gemini-2.5-flash-native-audio-preview-12-2025
GEMINI_TTS_MODEL=gemini-2.5-flash-preview-tts
GEMINI_EMBEDDING_MODEL=text-embedding-004

AI_ENABLED=true
AI_PROVIDER=gemini
AI_DEFAULT_LANGUAGE=ar
AI_MAX_OUTPUT_TOKENS=2048
AI_REQUEST_TIMEOUT_MS=30000
AI_MAX_FILE_SIZE_MB=10
AI_DAILY_USER_LIMIT=100
AI_DAILY_PHARMACY_LIMIT=500
AI_DAILY_ADMIN_LIMIT=2000
```

> **Note:** Never commit `.env` or real API keys to version control.

### 3. Seed Initial Data (Optional)

```bash
npm run seed
```

### 4. Run the Server

```bash
# Development (watch mode)
npm run start:dev

# Production build & start
npm run build
npm run start:prod
```

Once running:
- **REST API Base URL:** `http://localhost:4000/api/v1`
- **Swagger OpenAPI Docs:** `http://localhost:4000/api/v1/docs`

---

## Scripts

| Command | Description |
|---|---|
| `npm run start:dev` | Start NestJS in watch mode |
| `npm run build` | Compile TypeScript production build (`dist/`) |
| `npm run start:prod` | Run compiled production server (`node dist/main`) |
| `npm run test` | Run Jest unit test suites |
| `npm run test:watch` | Run Jest in watch mode |
| `npm run test:cov` | Generate Jest test coverage report |
| `npm run test:e2e` | Run end-to-end test suite |
| `npm run lint` | Run `oxlint --type-aware` on `src/` and `test/` |
| `npm run format` | Format TypeScript files with Prettier |
| `npm run seed` | Build and run the database seeder |

---

## Security & Privacy Design

- **Server-Side AI Keys:** `GEMINI_API_KEY` stays strictly on the backend. Live Voice uses short-lived ephemeral tokens.
- **No Direct AI DB Access:** AI models never query MongoDB directly; all tool calls pass through `AiToolsService` with strict `@Auth()` role/permission checks and `pharmacyId` tenant verification.
- **Human-in-the-Loop Prescriptions:** AI prescription extraction produces a draft (`needs_review`) only. Approval/rejection requires an authorized pharmacist.
- **Log Redaction & Prompt Injection Defense:** `AiPromptGuardService` wraps untrusted inputs and redacts API keys, emails, and phone numbers from logs.
- **Audio Privacy:** Raw voice audio is not stored by default.

---

## License

Private / Unlicensed (`UNLICENSED`).
