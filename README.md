# Academic OS · Local edition

## Start here

1. Extract the whole ZIP into a writable folder. Keep the folder together.
2. Install 64-bit Python 3.12 from https://www.python.org/downloads/ if needed. On Windows enable the launcher and Add Python to PATH.
3. On Windows double-click **Start-Windows.bat**. On macOS or Linux open a terminal in this folder and run `python3 start.py`. Debian or Ubuntu may need the python3-venv package.
4. First launch needs internet to install Python dependencies into .venv. Leave the terminal open. Visit http://127.0.0.1:8000 if the browser doesn't open. Create your private password, at least ten characters. No registration service or default password.
5. To stop, press Ctrl+C in the terminal. Start the same way next time. Node and Supabase are unnecessary for local use.

If port 8000 is occupied, stop the old process or use `.venv/Scripts/python.exe -m uvicorn backend.main:app --port 8010 --no-access-log` on Windows after setup. Use .venv/bin/python on macOS/Linux. Visit http://127.0.0.1:8010. If installation fails, check Python version, network and pip availability. Renaming .venv and starting again regenerates dependencies. Do not rename data unless intentionally creating a new workspace.

Docker alternative with recent Docker Compose (2.24+): run `docker compose up --build`. The included image installs English Tesseract. The named academic_data volume is separate from the native launcher. Use `docker compose down` to stop. Removing volumes deletes stored work.

## Try a study session

- Create a course, or select Load example courses. The three editable examples have no fabricated grades, files or progress. Empty courses can be removed from their own page.
- Enter syllabus lines like “Unit 1 > Conduction > Fourier's law”. Add notation, prescribed books, and professor instructions. For a syllabus upload choose Syllabus and use Import outline in the reader, review the proposed text, then save.
- Upload one or more PDF, DOCX, PNG, JPEG or UTF-8 TXT files. Confirm filename suggestions. Each batch uses one classification. Open the bell for pending work. Open an item to pause or retry. A duplicate in the same course is rejected. Changed files are independent uploads.
- In the reader compare the source with the transcription. Check math, tables and handwriting, edit the outline by line, link a syllabus topic, annotate and save before navigating. Use the course syllabus controls to explicitly record coverage and mastery. AI generation never marks mastery.
- Ctrl+K searches course details, page text, outlines, annotations and saved content. Notebook holds bookmarks and notes. Use dollar signs for inline math or double dollars for display math. Open a note or lesson and use Print / PDF, then Save as PDF in the print dialog.
- Problem Solver includes a local calculator. Try Differentiate with sin(x)*x^2, Solve with x^2=4, Convert with 5 km to m, Inverse with [[1,2],[3,4]] or Plot with cos(x). Explicit multiplication is required. Real solution sets, simple matrices and elementary functions are supported. Numerical plots sample 201 points and may misrepresent discontinuities.
- With Claude configured, select a page or course, depth and mode. Vision and Outline results can be applied to a page after review. Open source links to verify assertions. Use guided follow-ups for hints, or switch to Complete solution. For checking, include the question and your work together. Lesson threads save automatically.

## Optional services

Copy .env.example to .env in this directory. Restart after changes. Keep this file private. Never put keys in public or frontend. The launcher uses the existing environment first.

- Local OCR uses the **tesseract** command with English data. Install it and add its executable directory to PATH, restart, then check Settings. Without OCR or vision, an image remains available for manual transcription and is flagged for review. Re-upload after deleting an unneeded old copy to repeat extraction, or use Vision per page.
- For Claude set ANTHROPIC_API_KEY to your API key and CLAUDE_MODEL to a model ID enabled for your Anthropic account supporting images and tools. A chat subscription is separate from API billing. Settings indicates configuration presence only. AUTO_VISION=0 leaves automatic scan processing local. Set AUTO_VISION=1 only if you consent to automatic, potentially billable image requests for image uploads and low-text PDF pages. Explicit AI actions can send the selected page image, retrieved text, course details, teaching preferences, question and recent conversation to Anthropic. Stop cancels waiting in the browser and cannot undo provider charges.
- With Supabase, setting VOYAGE_API_KEY enables additional paid embedding requests for page text and queries. VOYAGE_MODEL must produce 1024-dimensional vectors. Set it before upload. Saving a page reindexes it. With no embeddings, retrieval uses course, page, text overlap and source priority.
- Local files live in data/ including os.db and UUID-named originals. A local password protects app access. Disk files are unencrypted. Use your OS account and drive encryption. Back up the whole data folder while stopped. Keep the password safe. There is no email recovery. Only run on a trusted computer. Keep the default loopback binding.

## Hosted configuration

This is a deployment guide, not a deployed service. Use a new dedicated Supabase project for one owner. Switching storage creates a separate workspace. Local data is not automatically migrated.

1. In the SQL editor execute database/001.sql then database/supabase.sql. The second script enables vector, RLS and revokes direct client access to workspace tables. It creates a private academic bucket. Verify the bucket remains private, with no permissive storage policies. The server uses a privileged DB connection, bypassing RLS. All access depends on its single-owner checks.
2. Disable public signups. Create and confirm one password user in Auth. Set OWNER_EMAIL to that address, SUPABASE_URL to the project HTTPS URL, SUPABASE_KEY to the server-only legacy service_role JWT and DATABASE_URL to a privileged direct or session pooler Postgres URI with SSL enabled. URL-encode special password characters. Use a secrets manager. Do not expose these in browser bundles.
3. Build the Dockerfile on a Python container host such as Render. Supply the four secrets together, HOSTS as exact comma-separated hostnames without schemes or spaces, HTTPS=1 and optional provider variables. Use one instance and one worker behind HTTPS. Set the health check to /health. Keep the app private behind an access gateway. Limit request sizes to 33 MB, allow long AI requests and configure private logs and backups. Do not expose local first-run enrollment publicly.
4. Verify denied anonymous access, owner login, upload, read, OCR, restart, deletion and sign-out with non-sensitive material first. Inspect the database and private bucket. Revoke app sessions with DELETE FROM sessions when rotating credentials. Test the provider flows below before relying on them.

## Architecture and development

- public/ contains prebuilt static files served on the same origin by FastAPI. frontend/app.ts is strict TypeScript with hash navigation. public/style.css and index.html are edited directly. frontend/art.py generates the original wireframe SVG. Bundled Inter, Lucide, KaTeX, marked and DOMPurify have license files in public/licenses. Review dependency licenses including PyMuPDF before redistribution.
- To rebuild after TypeScript edits, use Node.js with npm ci and then bash build.sh from this directory (Git Bash works). For TypeScript alone use npx tsc after installing packages. Use Python start.py to serve the result. Do not open index.html directly.
- backend/main.py implements authenticated API routes. GET /api/state returns preferences, courses, document coverage and recent entries. POST /api/upload accepts multipart files individually. GET /api/doc/{id} returns page outlines. GET or POST /api/page/{id}/{n} reads or updates a page. POST /api/ask stores a notebook entry or runs a provider workflow. GET /api/entry/{id} returns the thread. POST /api/math calls a time-limited subprocess. Request bodies and validation are defined in the Python models. Mutating calls require the X-OS header set to 1.
- backend/db.py handles SQLite or PostgreSQL and file storage. database/001.sql initializes owner, sessions, courses, documents, pages, jobs, entries and source links. Course metadata, preferences and bookmarks use JSON. backend/files.py runs a serial in-process worker and resumes Processing jobs on startup. backend/ai.py ranks chunks and handles versioned prompts, retry limits and calculator tool calls. backend/math_worker.py parses an allowlist of arithmetic operations.
- Development checks on Linux with Python 3.12 and headless Chromium included local sign-in, course management, file processing, search, math, desktop/mobile layouts and persistence. Run `python -m unittest discover -s tests -v` in the activated virtual environment without cloud credentials. Provider tool tests use fixtures only.
- Browser smoke test requires Playwright and Chromium. Install with `python -m pip install playwright` and `python -m playwright install chromium`. Run a separate clean server on port 8771 with DATA_DIR set to a new temporary folder and all external credentials blank. Run `python tests/browser.py` in another terminal. Never run this test against real work. It creates a disposable owner and test records.
- Live evaluation pending. Use non-sensitive handwritten notes, a scanned equation, a mixed diagram PDF and a multi-page lecture. Compare pages and citations with the originals. Check heat transfer, axial stress, a PDE derivation and coupled equations against independently solved examples. Inspect assumptions, units, reference order and guided pauses. Test invalid credentials, quotas, service outages, and recovery before deployment.

## Known boundaries

This is a working local build. It has not received a production security audit. The Windows batch wrapper, hosted deployment, Supabase, Voyage and live Anthropic calls require separate verification. There is no guarantee of handwriting or AI accuracy.

- Topic hierarchy is editable text per page. Coverage tracks pages and manually marked syllabus lines. There is no automatic per-topic mastery, version diff, visual region editor, or guaranteed exhaustive full-book explanation. Check the original for figures. DOCX and TXT use logical text blocks, not original pagination. Embedded DOCX graphics and some equations can be lost. PDFs render as page images. Annotations are text.
- AI uses up to eight relevant excerpts plus a selected image where available and six recent turns. Citation numbers are checked for range only. Math tool use depends on the model. Source fidelity, complete derivations, concept diagrams and correctness need review. Responses arrive after generation. The printed output depends on browser layout.
- Background jobs run inside one process. Pause takes effect between pages. Search caps matches at 100 per category. Recent history lists up to 500 entries. Large libraries need further pagination and indexing. PDF limit is 1,500 pages, text limit four million characters and file limit 32 MB. Use trusted documents. No external malware scanning or isolated file sandbox is included.
- The schema serves one private owner only. Do not use it for multiple users. Sessions expire after seven days. Use an external monitoring service if hosting. Back up before changes.
