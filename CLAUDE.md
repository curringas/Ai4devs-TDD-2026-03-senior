# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

LTI is a full-stack Talent Tracking System (ATS). The backend is an Express + TypeScript API using Prisma ORM against PostgreSQL. The frontend is a Create React App (React 18, TypeScript, Bootstrap 5).

## Commands

### Database (run from repo root)
```sh
docker-compose up -d          # Start PostgreSQL container
docker-compose down           # Stop container
```

### Backend (run from `backend/`)
```sh
npm run dev                   # Dev server with hot reload (ts-node-dev)
npm run build                 # Compile TypeScript to dist/
npm start                     # Run compiled dist/index.js
npm test                      # Run Jest tests
npx prisma migrate dev        # Apply schema migrations
npx prisma generate           # Regenerate Prisma client after schema changes
```

### Frontend (run from `frontend/`)
```sh
npm start                     # Dev server on http://localhost:3000
npm run build                 # Production build
npm test                      # Run Jest tests
```

### Root-level tests
```sh
# The root jest.config.js uses ts-jest for node environment tests
npx jest --config jest.config.js
```

To run a single test file:
```sh
npx jest path/to/file.test.ts
```

## Architecture

### Backend layered architecture (`backend/src/`)

- **`domain/models/`** — Active Record pattern. `Candidate`, `Education`, `WorkExperience`, and `Resume` are classes with `save()` methods that call Prisma directly. `Candidate` also has a static `findOne(id)`.
- **`application/services/candidateService.ts`** — Orchestrates validation + model persistence. `addCandidate()` validates input via `validator.ts`, creates domain model instances, and saves them.
- **`application/validator.ts`** — Pure validation functions. Phone must match Spanish format `(6|7|9)\d{8}`. Dates must be `YYYY-MM-DD`. Email/name have regex + length checks.
- **`presentation/controllers/candidateController.ts`** — Thin Express handler; delegates to `addCandidate()` from the service layer.
- **`routes/candidateRoutes.ts`** — Registers `POST /candidates` → controller.
- **`index.ts`** — Express app setup, CORS (origin: `http://localhost:3000`), Prisma middleware, file upload route at `POST /upload`.

### Data model (Prisma)

`Candidate` → has many `Education`, `WorkExperience`, `Resume`. All relations use `candidateId` FK. Email is unique on `Candidate`.

### Frontend (`frontend/src/`)

- **`App.tsx`** — Root component with routing.
- **`components/`** — `RecruiterDashboard`, `AddCandidateForm`, `FileUploader` (JS, not TS).
- **`services/candidateService.js`** — HTTP calls to the backend API.

### Environment variables

Backend `.env` requires `DATABASE_URL` (PostgreSQL connection string). The root `.env` / `docker-compose.yml` use `DB_PASSWORD`, `DB_USER`, `DB_NAME`, `DB_PORT`.

Backend runs on **port 3010**. Frontend dev server runs on **port 3000**.

## Key constraints

- When editing `id`-bearing requests, `validateCandidateData` skips all field validation — only new candidates are validated.
- The `Candidate.save()` method handles both create (no `id`) and update (with `id`) via Prisma upsert-like branching.
- Prisma schema has `binaryTargets = ["native", "debian-openssl-3.0.x"]` for Linux container compatibility.
