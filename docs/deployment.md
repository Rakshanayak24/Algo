# Public assessment demo deployment

This is a short-lived demo recipe for Vercel (static frontend) and Railway (API and supporting services). Railway does not run the Compose file as one deployment; create one Railway service for each process and use managed PostgreSQL and Redis. Keep the sample data fictional and remove the demo deployment when the review is complete.

## 1. Deploy the backend on Railway

Create a Railway project from GitHub repository `Rakshanayak24/Algo`, branch `main`. Add managed PostgreSQL and Redis. Create these six services from the same repository root and Dockerfile, overriding the start command for each:

| Service | Start command | Port / service variables |
|---|---|---|
| `api` | `npm run start` | `PORT=3000`, `DATABASE_URL` reference to Postgres, `REDIS_URL` reference to Redis, `SIMULATOR_URL=http://simulator.railway.internal:4000` |
| `simulator` | `npm run simulator` | `PORT=4000`, `API_INTERNAL_URL=http://api.railway.internal:3000` |
| `worker-card` | `npm run worker` | `API_INTERNAL_URL=http://api.railway.internal:3000`, `REDIS_URL` reference to Redis, `WORKER_STREAMS=jobs:urgent` |
| `worker-allocation` | `npm run worker` | same API and Redis variables; `WORKER_STREAMS=jobs:allocation` |
| `worker-department` | `npm run worker` | same API and Redis variables; `WORKER_STREAMS=jobs:department` |

Set these shared secrets to unique random values in Railway, not in source control: `AUTH_SECRET`, `INTERNAL_JOB_TOKEN`, and `DEPARTMENT_WEBHOOK_SECRET`. Use the same `INTERNAL_JOB_TOKEN` and `DEPARTMENT_WEBHOOK_SECRET` values in API, simulator, and worker services. The API runs Prisma migrations on startup. Wait for API health before testing the site.

Generate a public domain for the API and record it. Keep the simulator and workers private. Railway service reference variables can supply the managed database URLs; private service DNS uses `<service-name>.railway.internal` plus the service's listening port. See [Railway's Docker deployment guide](https://railway.com/guides/docker-compose) and [private networking documentation](https://docs.railway.com/networking/domains/working-with-domains).

## 2. Deploy the frontend on Vercel

Import the same GitHub repository into Vercel. Set the root directory to the repository root, framework preset to Vite, build command to `npm run build`, and output directory to `dist`. Add the production environment variable `VITE_API_URL` with the public HTTPS API URL from Railway, without a trailing slash. Redeploy after setting the variable. Vercel builds and serves the static bundle; it does not run the API or the persistent Redis stream workers in this setup. See [Vercel's Vite guide](https://vercel.com/docs/frameworks/frontend/vite).

Open the generated Vercel URL, sign in with a fictional demo role, and check browser devtools and the Railway logs for API errors. Test candidate status, admit-card status, and results. Only paste the Vercel URL into the assessment after this works.

## 3. Record the walkthrough

Record a screen walkthrough under three minutes. Show the live URL, sign in with a demo role, click through the candidate flows, and briefly show the repository README. In Loom or Google Drive, set access to anyone with the link as a viewer, then copy that share URL into the assessment. Do not show service secrets or real personal data.

This setup is for an assessment demo. The current backend retains a single-writer snapshot model and demo authentication. It is not a production examination service.
