# ParikshaHub

Reference implementation of the Algohire Software Engineer full-stack take-home. It focuses on the exam domain's integrity rules and documents the incomplete production pieces honestly.

## Run

Requirements: Docker with Compose. Start the stack with one command:

```sh
docker compose up --build
```

On Windows, run this from PowerShell in the project directory. Docker Desktop must be open and using Linux containers. If ports 3001 or 5173 are already taken, set `API_PORT` or `WEB_PORT` in `.env` (copy `.env.example` first). Keep `.env` private. The default Compose secrets and demo accounts are for local evaluation only.

Portal: http://localhost:5173 · API: http://localhost:3001 · Health: http://localhost:3001/health. PostgreSQL is available to the app as `postgres:5432` on the private Compose network; RustFS console: http://localhost:9001; S3 API: http://localhost:9000. The portal requires a role login. These local demo credentials are fictional and must never be reused outside this stack:

| Role | Username | Password |
|---|---|---|
| Candidate 001 | `candidate-001` | `Candidate-Demo-001!` |
| Candidate 002 | `candidate-002` | `Candidate-Demo-002!` |
| Candidate 003 | `candidate-003` | `Candidate-Demo-003!` |
| Board | `board-demo` | `Board-Demo-2026!` |
| Department | `department-demo` | `Department-Demo-2026!` |

Do not expose the demo credentials or Compose ports publicly. Configure a unique `AUTH_SECRET` and `INTERNAL_JOB_TOKEN` before any non-local deployment.

The API seeds three clearly fictional candidates and a demo centre at startup (`DEMO_SEED=false` disables the fixture). The API persists its domain snapshot and event history in PostgreSQL; Redis Streams carry background jobs with append-only persistence enabled. PostgreSQL, Redis and RustFS use named Docker volumes. `docker compose down` keeps this data; `docker compose down -v` deletes it.

For local Node development install Node 22, run `npm ci`, start Redis/PostgreSQL/RustFS with `docker compose up -d postgres redis object-store`, then use `npm run dev` and `npm run web` in separate terminals.

## Commands

```powershell
docker compose run --rm api npm test
docker compose run --rm api npm run scenario
docker compose run --rm -e API_URL=http://api:3000 -e SIMULATOR_URL=http://simulator:4000 api npm run scenario:e2e
docker compose run --rm -e API_URL=http://api:3000 api npm run load
docker compose run --rm api npm run typecheck
docker compose up -d --scale worker-card=2 --scale worker-allocation=2 --scale worker-department=2
```

`docker compose run --rm -e API_URL=http://api:3000 -e REQUESTS=2000 -e CONCURRENCY=100 api npm run load` tunes the lookup probe. It exercises the three seeded result records, so use a larger generated dataset before treating its throughput as a scale result. The `simulator` service exposes local payment, notification, scan-hub and department endpoints at port 4000. Its `POST /control` endpoint accepts `paymentMode` (`normal`, `duplicate`, `timeout`, `late`, `conflict`), `smsDropRate`, `whatsappDown`, `emailDown` and `departmentOffline`; `POST /reset` clears them. The live runner exercises representative flows with those simulators. Scale urgent card, allocation and department delivery workers independently with the Compose command above. To stop or restart one worker class use `docker compose stop worker-card` / `docker compose start worker-card`, `worker-allocation`, or `worker-department`; use `docker compose kill worker-card` to inject a worker crash. Redis Stream consumer groups reclaim pending jobs after a worker restarts.

## Demo API flow

Create candidates and centres with `POST /api/v1/candidates` and `/api/v1/centres`; payment callbacks are accepted at `/api/v1/payments/callback`; run allocation at `/api/v1/allocation/run`; create cards, post sheets, publish keys, and call `/api/v1/results/publish`. Request and event identifiers are returned or logged. See [OpenAPI](docs/openapi.yaml), [events and queues](docs/events.md), [solution and scenario status](docs/solution.md), and [operations](docs/operations.md).

## Vercel deployment

Vercel can host the static frontend; deploy the API and supporting services separately. Follow [the Vercel and Railway deployment guide](docs/deployment.md). The hosted demo uses fictional accounts and must not be used for real candidate information.

## Assessment deliverables

The repository contains source, migrations, automated tests, a domain scenario runner, load probe and the requested documents. Scenarios 1–18 are exercised at the domain level; not all have live fault-injection integration tests. The source is public at https://github.com/Rakshanayak24/Algo. Add a live URL and walkthrough link after deploying and recording them. The demo credentials are local-only and must be replaced before publication. Architecture gaps and scenario status are listed in the solution document.
