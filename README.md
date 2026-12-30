# PitchCalc — Cricket Score Calculator (Web, Android, iOS & API)

A lightweight, MCC Laws of Cricket–compliant ball-by-ball score calculation app sharing **one deterministic TypeScript scoring engine** across Web (Next.js), Android & iOS (React Native / Expo), and Backend (Node.js + PostgreSQL + WebSockets).

## Architecture

```
packages/engine/   # Shared MCC Laws of Cricket event-sourced scoring engine (zero runtime deps)
apps/api/          # Node.js HTTP + WebSocket sync API + PostgreSQL schema (with local JSON fallback)
apps/web/          # Responsive Next.js 15 / React 19 web app (all 12 screens, offline-first)
apps/mobile/       # React Native (Expo) Android & iOS app (SQLite offline storage + shared engine)
```

## Features

- **Individual Accounts**: Register, login, logout, forgot/reset password, profile management, cross-device match history. Supports local JWT auth out of the box plus optional Supabase Auth JWT verification (`SUPABASE_JWT_SECRET`).
- **Match Creation & Squad Setup**: Match name, Team A/B names, T10 / T20 / ODI / Test / Custom overs, toss winner & decision, batting first, custom player names, Playing XI selection, opening batters & bowler.
- **Ball-by-Ball Scoring**:
  - Normal runs: `0, 1, 2, 3, 4, 5, 6`
  - Wides: `WD`, `WD+1`, `WD+2`, `WD+Boundary (5)`, custom additional runs
  - No-Balls: `NB`, `NB+1..6`, `NB+Boundary`, `NB+Byes/Leg Byes/Additional`
  - Byes, Leg Byes, Penalty Runs
  - Wickets: Bowled, Caught, LBW, Run Out, Stumped, Hit Wicket, Retired Out, Retired Hurt, Timed Out, Obstructing the Field, Hit the Ball Twice, Handled the Ball
- **MCC Rules Engine (`@cricket/engine`)**:
  - Illegal deliveries (wides, no-balls, penalty runs) do not count toward the 6 legal balls.
  - Byes and leg byes count as legal balls and are not charged to the bowler (do not spoil maidens).
  - Automatic Free Hit awarding on qualifying no-balls and carry-forward on consecutive wides/no-balls.
  - Enforces free-hit dismissal restrictions (allows only Run Out, Obstructing the Field, Hit the Ball Twice).
  - Enforces wide dismissal rules (Stumped, Run Out, Hit Wicket allowed; Caught/LBW/Bowled blocked).
  - MCC Law 18.11 (2022) catch strike rotation and MCC Law 21.15 byes/leg-byes off no-balls.
  - Over completion, automatic strike rotation, maiden calculation, undo, edit-delivery replay, partnerships, fall of wickets, CRR, RRR, target, remaining runs/balls, and match result detection.
- **Offline-First & Duplicate Prevention**:
  - Every delivery carries a globally unique `clientEventId` (UUIDv4) and `revision`.
  - PostgreSQL (`delivery_events.client_event_id PRIMARY KEY`) and mobile SQLite enforce strict idempotency so replaying offline queues never creates duplicate balls.
  - WebSocket real-time sync updates open devices belonging to the same user.

## Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Build & Test the Shared Scoring Engine
```bash
npm run build:engine
npm test
```

### 3. Run the Backend API (Node.js + WebSocket + PostgreSQL/local fallback)
```bash
npm run dev:api
```
- Runs on `http://localhost:4000` (WebSocket at `ws://localhost:4000/ws`).
- Set `DATABASE_URL` (see `apps/api/.env.example`) to use PostgreSQL with `apps/api/schema.sql`. Without `DATABASE_URL`, it automatically persists locally to `apps/api/data/store.json`.

### 4. Run the Web App (Next.js)
```bash
npm run dev:web
```
- Opens on `http://localhost:3000`.
- Works offline immediately using local persistence, and automatically syncs when signed in with the API running.

### 5. Run the Mobile App (Android & iOS via Expo)
```bash
cd apps/mobile
npm install
npx expo start
```
- Uses `expo-sqlite` for offline match/delivery persistence and connects to the same backend API for cross-device sync.
