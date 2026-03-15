# SniperThink — Distributed File Processing System (Part 2)

A backend system that processes uploaded files asynchronously using Redis-powered background workers with concurrency control, retry logic, and PostgreSQL persistence.

---

## Architecture Overview

```
Client
  │
  ▼
Express API (server.js)
  │
  ├── POST /api/upload     → Save file → Create DB job → Push to Redis queue
  ├── GET  /api/jobs/:id   → Read job status + progress from PostgreSQL
  ├── GET  /api/results/:id → Read processed result from PostgreSQL
  └── GET  /api/queue/stats → Bull queue metrics
        │
        ▼
   Redis (Bull Queue)
        │
        ▼
   File Worker (workers/fileWorker.js)
   - Concurrency: 3 simultaneous jobs
   - Retries: 3 attempts with exponential backoff (2s, 4s, 8s)
   - Steps: Extract text → Word count → Paragraph count → Keywords → Save result
        │
        ▼
   PostgreSQL (results, job status, progress)
```

---

## Project Structure

```
project-root/
├── config/
│   ├── db.js           PostgreSQL pool + connection test
│   └── redis.js        Redis config + Bull queue factory
├── controllers/
│   ├── uploadController.js   Handles file upload + job creation
│   └── jobController.js      Job status, results, queue stats
├── routes/
│   └── index.js        All API routes + Multer middleware
├── services/
│   ├── fileProcessor.js  Text extraction, word count, paragraphs, keywords
│   └── queueService.js   Queue management helpers
├── workers/
│   └── fileWorker.js    Background worker — processes jobs from queue
├── models/
│   ├── migrate.js       Creates all DB tables + indexes + triggers
│   └── jobModel.js      All DB queries (files, jobs, results, users)
├── uploads/             Uploaded files (auto-created)
├── .env.example
├── package.json
└── server.js            Express app entry point
```

---

## Prerequisites

- **Node.js** v18+
- **PostgreSQL** v14+
- **Redis** v7+

---

## Local Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` with your credentials:

```env
PORT=5000
DB_HOST=localhost
DB_PORT=5432
DB_NAME=sniperthink_files
DB_USER=postgres
DB_PASSWORD=your_password
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
UPLOAD_DIR=./uploads
MAX_FILE_SIZE_MB=10
WORKER_CONCURRENCY=3
JOB_MAX_RETRIES=3
```

### 3. Create PostgreSQL database

```bash
psql -U postgres -c "CREATE DATABASE sniperthink_files;"
```

### 4. Run database migrations

```bash
npm run migrate
```

This creates:
- `users` — id, name, email
- `files` — id, user_id, file_path, uploaded_at
- `jobs` — id, file_id, status, progress, created_at
- `results` — id, job_id, word_count, paragraph_count, keywords

### 5. Start the API server

```bash
# Terminal 1
npm run dev
# → http://localhost:5000
```

### 6. Start the background worker

```bash
# Terminal 2
npm run dev:worker
```

You should see:
```
✅ PostgreSQL connected
🚀 File Worker started
   Concurrency: 3 simultaneous jobs
   Max retries: 3
   Waiting for jobs...
```

---

## API Reference

### POST /api/upload

Upload a PDF or TXT file for processing.

**Request** — `multipart/form-data`

| Field  | Type   | Required | Description             |
|--------|--------|----------|-------------------------|
| file   | File   | ✅       | PDF or TXT, max 10MB    |
| name   | string | ❌       | User name (optional)    |
| email  | string | ❌       | User email (optional)   |

**Response `201`**
```json
{
  "message": "File uploaded successfully. Processing started.",
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "fileId": "123e4567-e89b-12d3-a456-426614174000",
  "fileName": "report.pdf",
  "fileSize": 204800,
  "status": "pending"
}
```

---

### GET /api/jobs/:jobId

Get job status and progress.

**Response `200`**
```json
{
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "status": "processing",
  "progress": 60,
  "fileName": "report.pdf",
  "fileType": "pdf",
  "attempts": 1,
  "createdAt": "2025-01-01T00:00:00.000Z",
  "updatedAt": "2025-01-01T00:00:05.000Z"
}
```

**Job States:** `pending` → `processing` → `completed` / `failed`

---

### GET /api/results/:jobId

Get processing results for a completed job.

**Response `200` (completed)**
```json
{
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "status": "completed",
  "fileName": "report.pdf",
  "wordCount": 1200,
  "paragraphCount": 35,
  "topKeywords": [
    { "word": "system", "count": 18 },
    { "word": "data",   "count": 14 },
    { "word": "process","count": 11 }
  ],
  "completedAt": "2025-01-01T00:00:10.000Z"
}
```

**Response `202` (still processing)**
```json
{
  "jobId": "...",
  "status": "processing",
  "progress": 40,
  "message": "Job is still processing. Please check back shortly."
}
```

**Response `422` (failed)**
```json
{
  "jobId": "...",
  "status": "failed",
  "error": "File could not be parsed.",
  "attempts": 3
}
```

---

### GET /api/queue/stats

Get real-time queue metrics.

**Response `200`**
```json
{
  "queue": "file-processing",
  "stats": {
    "waiting": 2,
    "active": 1,
    "completed": 47,
    "failed": 3,
    "delayed": 0
  }
}
```

---

### GET /api/health

```json
{ "status": "ok", "timestamp": "2025-01-01T00:00:00.000Z" }
```

---

## Worker Design

**Concurrency** — 3 jobs run simultaneously by default (`WORKER_CONCURRENCY` env var). Each job is locked — Bull guarantees only one worker processes a given job at a time.

**Retry Strategy** — Failed jobs retry up to 3 times (`JOB_MAX_RETRIES`) with exponential backoff: 2s → 4s → 8s. After all retries exhausted, job is marked `failed` in the database.

**Progress Tracking** — Workers emit progress at each processing stage:
- 20% — text extraction complete
- 40% — word count complete
- 60% — paragraph count complete
- 80% — keyword extraction complete
- 100% — result saved

**Stalled Job Recovery** — Bull automatically re-queues stalled jobs (worker crashed mid-process) for retry.

---

## Database Schema

```sql
users   (id, name, email, created_at)
files   (id, user_id, file_path, file_type, file_size, uploaded_at)
jobs    (id, file_id, status, progress, attempts, error_msg, created_at, updated_at)
results (id, job_id, word_count, paragraph_count, keywords, completed_at)
```

---

## Quick Test with curl

```bash
# 1. Upload a file
curl -X POST http://localhost:5000/api/upload \
  -F "file=@/path/to/document.pdf"

# 2. Check job status (use jobId from upload response)
curl http://localhost:5000/api/jobs/<jobId>

# 3. Get results (once status = completed)
curl http://localhost:5000/api/results/<jobId>

# 4. Queue stats
curl http://localhost:5000/api/queue/stats
```
---

## 📄 Author

👨‍💻 **Tushar Mishra**  
📧 tm3390782@gmail.com  
