# PulseRead

PulseRead is a full-stack AI-curated news reader built with **FastAPI**, **React + Vite + Tailwind CSS**, **MongoDB (Motor)**, **GNews API**, and **Google Gemini (`google-genai`, `gemini-2.5-flash`)** with an optional **Groq** fallback.

---

## Implemented Features

- **Infinite-Scroll Normalized News Feeds (`/api/news`)**
  - Category feeds for **Tech** (`technology`), **Finance** (`business`), **Global** (`world`), and **Sports** (`sports`) via the GNews API.
  - `IntersectionObserver`-driven infinite scroll on the main viewport (with manual "Load more" fallback), optional keyword filtering (`q`), and pagination metadata (`page`, `page_size`, `total_articles`, `total_pages`, `has_prev`, `has_next`).
- **3-Bullet "Summarize / Vibe Check" Engine (`/api/ai/vibe-check`)**
  - Clicking **Summarize** on an article card uses `gemini-2.5-flash` via the `google-genai` SDK to condense the article into a 3-bullet summary, tone label, and sentiment tag, replacing the card snippet with a toggle back to the original content.
  - Client-side per-article caching avoids redundant AI calls during a session.
- **Reading Mode & Grounded Article Q&A (`/api/ai/qa`)**
  - Clicking a card thumbnail or headline opens Reading Mode with the article snippet, explicit **Add to History** and **Bookmark** actions, and an interactive multi-turn Q&A assistant.
- **Extra Chatbot Feature 1 — Personalized Daily Briefing (`/api/ai/daily-briefing`)**
  - Infers reader interests from MongoDB-persisted reading history and saved articles, fetches fresh category headlines, and synthesizes a structured briefing with category takeaways and highlighted titles.
- **Extra Chatbot Feature 2 — PulseBot News Concierge (`/api/ai/chat`)**
  - Slide-over multi-article chatbot drawer grounded in the active feed headlines, saved bookmarks, and reading history.
- **Groq & Local Extractive Fallback**
  - Automatically falls back to Groq's chat completions API if `GROQ_API_KEY` is configured and Gemini fails/is unset, or to a deterministic server-side extractive digest (`local`) when neither AI API key is configured.
- **MongoDB Atlas-Compatible Persistence (`/api/library/*`)**
  - Stores **Saved Articles** and **Reading History** (with `last_read_at` and `read_count` upsert tracking) in MongoDB via `motor`.
  - Supports `mongodb://` local instances and `mongodb+srv://` MongoDB Atlas clusters.
- **UI States**
  - Skeleton loading states, retryable error banners, empty states, pagination controls, and health status notice when MongoDB is disconnected.

---

## Project Structure

```text
PulseRead/
├── .env.example
├── .gitignore
├── README.md
├── backend/
│   ├── requirements.txt
│   ├── app/
│   │   ├── config.py
│   │   ├── db.py
│   │   ├── dependencies.py
│   │   ├── main.py
│   │   ├── schemas.py
│   │   ├── routers/
│   │   │   ├── ai.py
│   │   │   ├── health.py
│   │   │   ├── library.py
│   │   │   └── news.py
│   │   └── services/
│   │       ├── ai_service.py
│   │       └── news_service.py
│   └── tests/
│       └── test_api.py
└── frontend/
    ├── index.html
    ├── package.json
    ├── postcss.config.js
    ├── tailwind.config.js
    ├── tsconfig.json
    ├── vite.config.ts
    └── src/
        ├── App.tsx
        ├── main.tsx
        ├── index.css
        ├── api/client.ts
        ├── types/index.ts
        ├── utils/format.ts
        └── components/
            ├── ArticleModal.tsx
            ├── BriefingModal.tsx
            ├── ChatDrawer.tsx
            ├── LibraryView.tsx
            ├── Navbar.tsx
            ├── NewsCard.tsx
            └── Pagination.tsx
```

---

## Configuration & Environment Variables

Copy `.env.example` to `.env` in the repository root (or inside `backend/`) and configure your credentials:

```bash
cp .env.example .env
```

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `GNEWS_API_KEY` | Yes (for live feeds) | `""` | API key from [gnews.io](https://gnews.io/) |
| `GNEWS_BASE_URL` | No | `https://gnews.io/api/v4` | GNews API base URL |
| `GNEWS_LANGUAGE` | No | `en` | Language filter for GNews queries |
| `GNEWS_COUNTRY` | No | `""` | Optional 2-letter country code (blank for worldwide) |
| `GEMINI_API_KEY` | Yes (primary AI) | `""` | Google AI Studio API key for `google-genai` |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Gemini model ID |
| `GROQ_API_KEY` | No | `""` | Optional Groq API key used only as fallback if Gemini fails/is unset |
| `GROQ_MODEL` | No | `llama-3.3-70b-versatile` | Groq fallback model ID |
| `GROQ_BASE_URL` | No | `https://api.groq.com/openai/v1` | Groq OpenAI-compatible base URL |
| `MONGODB_URI` | Yes (for persistence) | `mongodb://localhost:27017` | Local MongoDB or MongoDB Atlas `mongodb+srv://...` connection string |
| `MONGODB_DB_NAME` | No | `pulseread` | Target MongoDB database name |
| `CORS_ORIGINS` | No | `http://localhost:5173,http://127.0.0.1:5173` | Allowed frontend origins |
| `HTTP_TIMEOUT_SECONDS` | No | `15.0` | Timeout for upstream HTTP calls |
| `VITE_API_BASE_URL` | No | `/api` | Frontend API base URL (Vite proxies `/api` to `http://localhost:8000`) |

### MongoDB Setup (Local or Atlas)

- **Local MongoDB**: Run MongoDB on port `27017` and keep `MONGODB_URI=mongodb://localhost:27017`.
- **MongoDB Atlas**:
  1. Create a cluster in MongoDB Atlas and add a database user.
  2. Allow your client IP in Network Access.
  3. Set `MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority`.
  4. On startup, PulseRead creates indexes on `saved_articles` and `reading_history` automatically.

---

## Running Locally

### 1. Backend (FastAPI)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Interactive API docs are available at `http://localhost:8000/docs` and health status at `http://localhost:8000/api/health`.

### 2. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` requests to `http://localhost:8000`.

### 3. Running Tests & Build Checks

- **Backend unit tests**:
  ```bash
  cd backend
  pytest
  ```
- **Frontend type-check & production build**:
  ```bash
  cd frontend
  npm run build
  ```

---

## API Overview

- `GET /api/health` — MongoDB connectivity and provider configuration status.
- `GET /api/news?category={tech|finance|global|sports}&page=1&page_size=10&q=...` — Normalized, paginated GNews feed.
- `POST /api/ai/vibe-check` — 3-bullet Vibe Check summary + sentiment tag.
- `POST /api/ai/qa` — Grounded article Q&A.
- `POST /api/ai/chat` — PulseBot multi-article feed & library concierge chat.
- `POST /api/ai/daily-briefing` — Personalized Daily Briefing from reading history, saved articles, and fresh headlines.
- `GET /api/library/saved`, `POST /api/library/saved`, `DELETE /api/library/saved/{article_id}` — Saved articles CRUD.
- `GET /api/library/history`, `POST /api/library/history`, `DELETE /api/library/history/{article_id}`, `DELETE /api/library/history` — Reading history CRUD.

---

## Known Limitations

- **GNews Free Tier Constraints**: GNews free plans cap articles per request (`max=10`), may restrict `page > 1` pagination depending on your plan, and truncate full article bodies in the API response.
- **Article Q&A Context Scope**: Answers are grounded strictly in the title, description, and content snippet returned by GNews (PulseRead does not scrape external publisher pages).
- **Single Default User Context**: Persistence defaults to `user_id="default"` unless callers pass an `X-User-Id` HTTP header; authentication/login is not included.
