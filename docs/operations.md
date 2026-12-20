# Operations

## Local deployment

`docker compose up --build` starts PostgreSQL 16, Redis 7, RustFS, the API, three worker classes and the Vite portal. Compose is a development topology with sample credentials and must not be exposed to the internet. Scale queues independently with `docker compose up -d --scale worker-card=2 --scale worker-allocation=2 --scale worker-department=2`. For local Node development install Node 22 dependencies, start the stateful services with Compose, then run API and portal commands separately.

## Release and result-day plan

The assessment peak is 9 lakh card downloads in 48 hours (about 5.2 requests/second average, bursts can be much larger) and 20 lakh result lookups in one hour (about 556/second average). Put immutable cards behind a CDN and serve a precomputed result read model from PostgreSQL replicas or a static object snapshot behind a CDN. Keep the publication gate separate from scoring: materialize and validate one revision, then flip a single version pointer at the announced minute. Do not call scoring synchronously from lookups.

Measured containerized local probe (2026-12-20): 2,000 authenticated result lookups at concurrency 100 against the three seeded rows completed in 1.70 seconds (1,176 requests/second), with p50 56 ms, p95 281 ms and p99 395 ms. This is a small Docker smoke measurement, not a production capacity claim: it uses three rows, no geographic network, and no CDN or generated peak-sized dataset. Run the containerized load command in the README with a generated dataset before drawing capacity conclusions. The single API writer and snapshot serialization will be the first limit. Queue workers reclaim pending stream entries, retry with bounded exponential delays and send poison jobs to a dead-letter stream. Track queue age, worker heartbeats, database pool saturation, object storage errors, notification delivery lag, publish gate status and revision counts.

At 100 SMS/second, 9 lakh sends need at least 150 minutes absent parallel capacity; therefore SMS alone cannot satisfy a 30-minute goal. Enqueue before publication, use contracted throughput or split over SMS and WhatsApp, and track per-candidate channel delivery receipts. Compose includes local payment, SMS/WhatsApp/email, scan-hub and department simulators with fault switches. These exercise fallback and retry behavior but do not replace provider-grade adapters, delivery receipts, security controls or contractual throughput.

## Integrity, monitoring, cost

Use transactional outbox writes with every state mutation and inbox deduplication keyed by consumer plus event ID. Payment/refund identities and candidate-seat/revision constraints must be database unique constraints. Reconcile gateway status query disagreements daily and alert on any unbalanced ledger. Sign department webhook payloads (HMAC SHA-256 over timestamp and raw body), include revision and event IDs, retry until a signed acknowledgement, and expose replay by event ID.

### Cost estimate method

The local Compose stack has no recurring cloud charge. For a deployment estimate, use AWS ap-south-1 (Mumbai), 730 hours/month, on-demand rates and a pilot topology of two small API/worker compute nodes, single-AZ managed PostgreSQL, one small Redis-compatible cache, 100 GB object storage, and 1 TB/month internet egress. Price the selected instance sizes and backup retention in AWS Pricing Calculator; add public IPv4/NAT/load-balancer charges and taxes. Keep SMS/WhatsApp/email charges as a separate variable because they depend on contract and delivery volume. Do not treat a pilot estimate as a peak-day production budget: the assessment's 9 lakh card downloads and 20 lakh hourly result lookups need a measured CDN, egress and database plan. AWS documents that RDS charges depend on region, instance hours, storage, backups and transfer; its ElastiCache small-node example is US East and must not be reused as a Mumbai quote. See [RDS pricing](https://aws.amazon.com/rds/postgresql/pricing/), [ElastiCache pricing examples](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.deployment.html), [S3 pricing](https://aws.amazon.com/s3/pricing/) and [AWS Pricing Calculator](https://calculator.aws/).

Suggested alerts: any over-capacity seat write, missing sheet after attendance close, outbox age > 1 minute, queue oldest age > 5 minutes, result publication gate failure inside 15 minutes, delivery failure > 2%, and database availability below SLO.
