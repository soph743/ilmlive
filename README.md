### ilm live

ilm live alpha is now available for demo at [ilmlive.onrender.com](https://ilmlive.onrender.com/) !

### hackathon

this project was created for the 2026 Tech Sisters hackathon.

### dev setup

The repo has two apps: a Flask JSON API (`backend/`) and the React website (`frontend/`). Run both, in two terminals.

#### backend
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python run.py
```

The API runs on http://localhost:5001 (health check: http://localhost:5001/api/health). There are no pages on Flask; the website is the React frontend.

Set `PORT` in `.env` to change ports if needed.

Accounts are stored in Firebase Authentication (see below).

#### frontend

Requires [Node.js](https://nodejs.org) 20+.

```bash
cd frontend
npm install     # once
npm run dev     # http://localhost:5173 (forwards /api/... to Flask on 5001)
npm test        # recommender + schedule tests
```

Open http://localhost:5173. If you change Flask's `PORT`, update the proxy in `frontend/vite.config.js` too.

### accounts

- **Viewers** (learners) can sign up any time.
- **Streamers** (teachers) need an invite code once, when they first create their account. Codes are set in `STREAMER_INVITE_CODES` in `backend/.env` (comma-separated) and checked on the server.
- Signing in never needs a code.
- Passwords must be at least 8 characters (checked in the frontend and enforced by Flask). Firebase stores and verifies them.

Teachers, circles, chat, notes, and profile extras (bio, interests, follows…) are still demo data in the browser.

### go live (streamers)

Streamer accounts get a **Go live** tab in the sidebar. They pick a title (blank = `MM-DD-YYYY HH:MM`), a required topic, up to three tags, and a required approximate duration, then land on the new stream's page to press **Start stream**. The stream shows as **Live now** on Home and Discover (alongside the demo circles) until the host presses **Finish & go offline**; the duration is only shown on the card and never ends the stream.

Created streams are stored by Flask (`/api/streams`) in a JSON file, `backend/data/streams.json` by default (set `STREAMS_FILE` to change it). On Render's free tier that disk is temporary, so created streams are cleared on each deploy/restart. See `frontend/README.md` for what's left to connect.

### firebase setup

1. In the [Firebase console](https://console.firebase.google.com), open the project (or create one).
2. **Build > Authentication > Get started**, then under **Sign-in method** enable **Email/Password**.
3. **Project settings (gear icon) > General**: if there's no web app yet, click the `</>` icon to register one (no hosting needed). Copy the **Web API key** into `FIREBASE_API_KEY` in `backend/.env`.
4. **Project settings > Service accounts > Generate new private key**. Save the downloaded file as `backend/firebase-service-account.json` and set `FIREBASE_CREDENTIALS=firebase-service-account.json` in `backend/.env`. This file is a secret: it's gitignored, never commit it, and share it with teammates privately.

The app won't start until both values are set. Users show up under **Authentication > Users** in the console; each user's role (viewer/streamer) is stored as a custom claim.

### livekit setup (live video)

Live video uses [LiveKit](https://livekit.io) over WebRTC; the free Cloud tier is enough.

1. Create a project at https://cloud.livekit.io.
2. **Settings > Keys**: create an API key. Put the values in `backend/.env`:
   ```
   LIVEKIT_URL=wss://<your-project>.livekit.cloud
   LIVEKIT_API_KEY=...
   LIVEKIT_API_SECRET=...
   ```
   The secret is like a password: never commit it.
3. `pip install -r requirements.txt` again (adds `livekit-api`), then restart Flask.

How it works: each circle is a LiveKit room (`circle-<slug>`). Flask's `POST /api/live/<slug>/token` gives streamer accounts a token that can publish camera, mic and screen share, and gives viewers a watch-only token. On a circle page, streamers see **Start stream / Share screen / End stream**; viewers just watch. Leaving the page ends a broadcast. Browsers only allow camera access on `https://` or `localhost`.

To test, sign in as a streamer in one browser and as a viewer in another (or a private window) and open the same circle.

### deployment (Render)

The whole app runs as **one Render web service**: the build installs the Python
packages and builds the React app, then gunicorn runs Flask, which serves the
API under `/api/...` and the built frontend (`frontend/dist`) for everything
else. Because the site and API share one origin, the session cookie works with
no CORS setup. The config lives in `render.yaml`.

1. Push the branch to GitHub. `render.yaml` deploys the `ilmlive-alpha` branch; change `branch:` to deploy another.
2. In the [Render dashboard](https://dashboard.render.com): **New > Blueprint**, pick the repo. Render reads `render.yaml` and asks for the secret values: `FIREBASE_API_KEY`, `STREAMER_INVITE_CODES`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`. `SECRET_KEY` is generated automatically.
3. Give the service the Firebase service account, in one of two ways:
   - **Secret File (default):** open the **ilmlive** service > **Environment > Secret Files** and add a file named exactly `firebase-service-account.json` (singular "service"; the name must match) containing the service account JSON. Render mounts it at `/etc/secrets/firebase-service-account.json`, which is what `FIREBASE_CREDENTIALS` points to. Add it to the service itself, not only to an environment group that isn't linked to the service.
   - **Environment variable:** add `FIREBASE_CREDENTIALS_JSON` and paste the whole JSON file as its value. This takes priority over `FIREBASE_CREDENTIALS`.

   Then use **Manual Deploy > Deploy latest commit**: changing secrets doesn't fix a deploy that already failed. If the file still isn't found, the deploy log says which path it looked for and which JSON files are actually in that folder.
4. In the Firebase console: **Authentication > Settings > Authorized domains**, add `<your-service>.onrender.com`.

Notes:
- `APP_ENV=production` turns on secure (HTTPS-only) cookies and makes the app refuse to start with the default `SECRET_KEY`.
- On the free plan the service sleeps after ~15 minutes without traffic; the next visit takes 30-60 s to wake it.
- To try the production setup locally: `cd frontend && npm run build`, then `cd ../backend && gunicorn run:app` and open http://localhost:8000. (Leave `APP_ENV` unset locally, since secure cookies need https.)

### project structure

```
backend/
├── run.py              # entry point
├── requirements.txt
├── .env.example
└── app/
    ├── __init__.py     # create_app() factory
    ├── config.py
    ├── firebase.py     # Firebase Auth: sign up, log in, roles, updates
    └── routes/
        ├── __init__.py # registers blueprints
        ├── auth.py     # /api/auth/... (signup, login, logout, me, credentials)
        └── api.py      # other JSON API routes (/api/health)

render.yaml             # Render deployment (one web service)

frontend/               # React + Vite (see frontend/README.md)
├── index.html
├── package.json
├── vite.config.js
└── src/
    ├── pages/          # Auth, Home, Discover, Account, Live
    ├── components/
    ├── hooks/
    ├── lib/            # pure logic (schedule, recommend, feed) + tests
    └── services/       # data layer (auth.js calls Flask; the rest is still demo data)
```
