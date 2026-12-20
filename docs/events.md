# Event and queue catalogue

All event envelopes use `{id, type, version, at, aggregateId, data}`. `id` is stable across retries; timestamps are UTC epoch milliseconds. Version 1 consumers should ignore unknown fields. Domain mutations persist the state snapshot and append event records to PostgreSQL `Outbox` in the same transaction. Redis job streams carry scheduled work; an automatic outbox-to-Redis relay and `Inbox` consumer records are not implemented yet.

| Name / queue | Data (inside envelope) | Producer | Consumer | Retry / idempotency |
|---|---|---|---|---|
| `CandidateApplied` | `{candidateId}` | Candidate API | Eligibility and application read model | Exponential backoff; candidate ID |
| `PaymentReconciled` | `{eventId,status,paid}` | Payment callback/status query | Fee ledger | Gateway event ID; unique event key |
| `AllocationCompleted` | `{allocated}` | Allocation worker | Admit-card worker | Allocation version; candidate-seat uniqueness |
| `AdmitCardIssued` | `{version,valid,hash}` | Card worker | Candidate status and QR read models | Candidate + card version; old card invalidated |
| `SheetReceived` | `{candidateId,imageHash}` | Hub simulator/API | Sheet integrity and scoring | Batch sheet ID plus content hash |
| `AnswerKeyPublished` | `{keyVersion}` | Examination control | Score workers | Key version; immutable key document |
| `ResultPublished` | `{revision,reason,keyVersion,normVersion,count}` | Publication coordinator | Candidate read model and departments | Revision ID; immutable result rows |
| `NotificationQueued` | `{channel,revision}` | Notification coordinator | SMS/WhatsApp adapters | Candidate/channel/revision unique key |
| `jobs:urgent` | `{id,type:"card",candidateId}` | API | Admit card worker group | Redis consumer group; pending entries reclaimed after worker loss; job ID idempotency key |
| `jobs:allocation` | `{id,type:"allocate"}` | API | Allocation worker group | Redis consumer group; pending entries reclaimed; deterministic rerun |
| `jobs:department` | `{id,type:"department",event}` | Result publication API | Department delivery worker group | Signed revision event; back-off then dead-letter after five attempts; endpoint deduplicates event ID |
| `jobs:dead` | `{stream,messageId,error,job,attempts}` | Worker | Operator/replay tool | Poison messages retained with source stream and error |

The API persists its domain snapshot and event history to PostgreSQL before acknowledging mutations. A database transaction writes each new event to `Outbox` with the snapshot update. Redis Streams use AOF persistence and consumer-group recovery; pending jobs are reclaimed after worker loss. The current single API process is the only writer; horizontal API replicas need database locking/version checks. The department simulator verifies `X-Pariksha-Timestamp`, `X-Pariksha-Event-Id` and `X-Pariksha-Signature: sha256=<HMAC>` over `timestamp + "." + raw_body`, deduplicates event IDs and can be switched offline. Payment, notification and scan-hub simulators are available through the Compose `simulator` service; see the README for fault controls. The outbox-to-Redis relay is still a gap, so state and event history are atomic but job scheduling is a separate write.
