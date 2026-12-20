# ParikshaHub solution

## Scope and derived requirements

The board requires exactly-once business effects despite at-least-once delivery, auditable versions of keys and results, capacity-safe deterministic allocation, private candidate records, deadline-aware publication, and resumable asynchronous work. Payment status query and callbacks can disagree; this reference implementation treats a verified success event as authoritative and records its event ID idempotently. Production must reconcile status-query conflicts into a manual exception queue rather than silently reverse a captured payment. Accessibility is a hard constraint; the current allocator never assigns beyond represented accessibility capacity and can leave a candidate unassigned rather than violate the constraint. A production run should report unassigned candidates as an explicit allocation exception.

## Architecture and decisions

```mermaid
flowchart LR
 Candidate --> API[Express API]
 API --> Domain[Domain core / read views]
 API --> Redis[Redis priority queues]
    Redis --> CardWorker[Urgent card workers]
    Redis --> AllocationWorker[Bulk allocation workers]
    Redis --> DepartmentWorker[Signed department delivery worker]
 Domain --> PG[(PostgreSQL snapshot + migrations)]
 CardWorker --> API
 AllocationWorker --> API
 API --> Web[React + Vite portal]
 S3[RustFS object store, not yet wired]
```

The API keeps one in-memory domain cache and persists a versioned JSON snapshot to a single PostgreSQL row before acknowledging every mutation. A transaction writes the snapshot and new event records to the PostgreSQL outbox together; startup restores that snapshot. Redis job scheduling is still a separate write without an outbox relay. Separate card, allocation and department worker services communicate with the single API writer and consume acknowledged Redis Streams, so each class scales independently; API replicas must remain at one until optimistic concurrency or database-level aggregate locking is added. The normalized Prisma tables document the target model; domain writes currently use the snapshot row rather than those normalized tables.

| Decision | Choice | Reason / consequence |
|---|---|---|
| Allocation | Paid or waived applicants only; stable application-time then ID ordering; district preference then centre ID and shift; capacity counters per centre/shift | Repeatable output; explicit unassigned candidates when hard accessibility capacity is exhausted |
| Money | Gateway event ID as idempotency key; unique objection/refund identity | Reordered callbacks do not double charge/refund |
| Scoring | Key and normalisation versions saved on each immutable result revision | Revisions retain explanation and provenance |
| Async transport | PostgreSQL outbox plus Redis Streams with consumer groups, pending-entry reclaim, acknowledgements and dead-letter stream | State/events commit together; scheduled job enqueue still needs an outbox relay |
| Files | RustFS S3-compatible service in Compose; hashes tracked on sheets/cards | Binary image upload and PDF output remain to be wired |
| Publication | A single atomic revision creation in domain core, gated on all allocated candidates having review-complete sheets | No partial result in this implementation; unresolved review blocks publication |

## Conflicts and open questions

Exact-minute publication conflicts with a requirement to wait for all manual reviews. The platform blocks release until all relevant sheets are resolved; the board must choose a later announced minute if the review queue is incomplete. “Fair” allocation is underspecified; the implementation uses the given preference and application time ordering. A cancelled centre reallocation policy and whether reassignment can displace candidates are unspecified; preserve unaffected seats and re-run only affected candidates in a production allocator. SMS “at least one channel” cannot be guaranteed from a vendor that silently drops messages; delivery receipts and retry to WhatsApp/email are required. Department delivery uses revision IDs and must retain an outbox until acknowledgement. Authentication, role definitions, retention and appeal deadlines require board policy.

## Scenario coverage

| Scenario | Status |
|---|---|
| 1 payment retry/callback | Live payment simulator exercises duplicate callback; domain tests cover repeated event IDs and waivers |
| 2 deterministic allocation | Generated-sequence test; domain/API |
| 3 centre cancellation | Domain operation and automated test; candidate movement, old-card invalidation, replacement card and notification |
| 4 background card worker kill/restart | Live runner verifies queued card work; stream reclaim is implemented, but automated runner-driven container kill is not |
| 5 photo update priority | Domain method and priority queue; photo update endpoint |
| 6 concurrent card status | Read API and 2,000-lookup load probe exist; probe uses three seeded results |
| 7 duplicate/interrupted scan | Live scan-hub simulator disconnects after a chunk, resumes the batch and replays duplicates |
| 8 human review | Review queue/resolve endpoint; publication waits for ready sheets |
| 9 paid objections/refunds | ₹100 objection ledger and exactly-once refund model; provider settlement adapter absent |
| 10 revised key and normalization | Versioned key, re-scoring, normalization and revision tests |
| 11 worker crash during rescore | Publication is atomic in the single-writer process; dedicated staged rescore crash integration test remains |
| 12 scheduled release/read model | Time gate and PostgreSQL-backed API state; static high-volume read model/CDN not implemented |
| 13 vendor delivery fallback | Live SMS/WhatsApp/email simulator with deterministic drops, idempotent receipts and fallback |
| 14 corrected revision/department retry | Corrections require a reason; signed revision events retry through a separate worker and deduplicate at the department simulator |
| 15 late attendance | Sequence-ordered attendance; confirmed absentees are excluded from publication and revision rebuild |
| 16 corrupt image | Corrupt upload quarantine and review event; simulator does not yet inject image corruption in the live scenario |
| 17 event schema evolution | Event envelope versions exist; old/new deployed consumer compatibility test remains |
| 18 rebuild merit list | Revision rebuild from stored sheets, key and normalization stats; tested for exact equality |

## AI use and verification

AI assistance was used to draft the implementation and documents. The implementation was checked with TypeScript compilation, automated domain tests, the 18-case domain runner, a live API/worker/simulator runner, and dependency installation reported zero vulnerabilities. The live runner covers representative flows, not all 18 scenarios or container-kill cases. Review every decision and line before presenting the work; the assessment explicitly expects the candidate to explain and modify it live.

## Known limitations

The source is public at https://github.com/Rakshanayak24/Algo. A live deployment and walkthrough video still need to be created by deploying the demo and recording it. No real personal data is included. The portal has demo role authentication and role-scoped candidate data, but production identity should use a managed provider and rotated secrets. The API and domain are still one service, persistence is a single-writer snapshot, and Redis enqueue is not transactional with database state. PDF card generation and binary object uploads are absent; the live runner covers representative service flows, but it does not yet automate every scenario or kill/restart containers itself. The load probe uses only demo rows.
