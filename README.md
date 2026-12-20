# VCT Instinct — Clutch or Choke?

A daily VALORANT Champions Tour prediction game built on real pro match footage. Watch a 1v2–1v5 round unfold, call **CLUTCH** or **CHOKE** before the decisive moment, then watch the reveal and compare your read with everyone else.

**Live site:** [vct-instinct.vercel.app](https://vct-instinct.vercel.app)

---

## Features

- **Unified Daily Challenge** — Every visitor plays the same 5 rounds each UTC day (resets at `00:00 UTC`), balanced ~50/50 between clutches and chokes.
- **Anti-spoiler split-asset playback** — Setup and reveal segments are stored separately under opaque UUID paths (`clips/<uuid4>/setup.mp4`, `reveal.mp4`, `poster.jpg`). The reveal URL and outcome are never sent to the browser until your call is locked.
- **Guest → Account claim (anti-cheese)** — Play immediately as a guest. If you sign up or sign in after finishing today's run, your score moves straight into your profile and leaderboard — and prevents replaying today's 5 clips.
- **7-day idle login expiry** — Returning within a week keeps you signed in; staying inactive for over 7 days automatically clears saved browser credentials.
- **Post-reveal crowd split & share cards** — After each reveal, see how other players called it (`CLUTCH %` vs `CHOKE %`) and generate a spoiler-free `1200×630` PNG scorecard for Discord.
- **Community round suggestions** — Players can suggest iconic VCT clutches or chokes right from the Results screen or footer for manual review and trimming in Studio.
- **Control Room (`/studio`)** — Staff-only dashboard for clips, challenges, modes, analytics, and community suggestions.

---

## Architecture

| Layer | Tech | Production Host |
| --- | --- | --- |
| **Frontend** | React 19, Vite 6, Tailwind CSS 3.4, TanStack Query | Vercel |
| **Backend** | Django, Django REST Framework, Gunicorn, WhiteNoise | Render |
| **Database** | PostgreSQL (`DATABASE_URL`) · SQLite for local dev | Neon |
| **Media Storage** | Split 720p MP4s + JPEG posters (`MEDIA_STORAGE=s3`) | Cloudflare R2 |

---

## Local Development

### Backend

```powershell
cd backend
python -m pip install -r requirements.txt
Copy-Item .env.example .env
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver 127.0.0.1:8000
```

### Frontend (second terminal)

```powershell
cd frontend
npm install
npm run dev
```

| Service | Local URL |
| --- | --- |
| Frontend | http://localhost:5173 |
| API | http://127.0.0.1:8000/api/ |
| Health check | http://127.0.0.1:8000/api/health/ |
| Django admin | http://127.0.0.1:8000/django-admin/ |
| Control Room | http://localhost:5173/studio |

---

## Testing

```powershell
# Backend test suite
cd backend
python manage.py test

# Frontend production build
cd frontend
npm run build
```

---

## Environment Variables

See `backend/.env.example` and `frontend/.env.example` for full templates. **Never commit real credentials.**

### Backend (`Render`)
- `DJANGO_DEBUG=False`
- `DJANGO_SECRET_KEY` *(required strong random key when `DJANGO_DEBUG=False`)*
- `DJANGO_ALLOWED_HOSTS` *(e.g. `.onrender.com`)*
- `CORS_ALLOWED_ORIGINS` / `CSRF_TRUSTED_ORIGINS` *(e.g. `https://your-site.vercel.app`)*
- `DATABASE_URL` *(PostgreSQL connection string)*
- `MEDIA_STORAGE=s3`
- `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_ENDPOINT_URL`, `R2_REGION=auto`, `R2_PUBLIC_DOMAIN` *(bare hostname, or leave empty with `R2_SIGNED_URLS=True`)*

### Frontend (`Vercel`)
- `VITE_API_URL` *(your backend origin, e.g. `https://your-api.onrender.com`, no trailing `/`)*

---

## Project Layout

```text
VCT-Instinct/
├── backend/
│   ├── apps/
│   │   ├── accounts/       Auth, profiles, progress, admin command
│   │   ├── achievements/   Badge definitions and unlock evaluation
│   │   ├── analytics/      Staff overview metrics
│   │   ├── clips/          Clips, split-asset media, AI trim review, community suggestions
│   │   ├── common/         Media serving, exception handler, URL helpers
│   │   ├── games/          Game modes, scoring config, home payload
│   │   ├── leaderboard/    Daily, weekly, and all-time standings
│   │   ├── predictions/    Prediction lock, scoring, crowd split aggregation
│   │   └── sessions/       Daily challenge, solo runs, guest claim, results
│   ├── config/             Django settings, URLs, R2 storage backend
│   ├── scripts/            R2 asset uploader
│   ├── Procfile            Gunicorn entrypoint
│   └── r2-cors.json        Cloudflare R2 CORS policy template
├── frontend/
│   └── src/
│       ├── components/     Shared UI, Navbar, Footer, Modal
│       ├── features/       Gameplay, Studio, and community suggestion modules
│       ├── lib/            API client, guest/auth storage, share card generator
│       ├── pages/          Home, Gameplay, Results, Leaderboard, Profile, Auth, Studio
│       └── providers/      Auth and toast contexts
└── render.yaml             Render Blueprint configuration
```

---

## Disclaimer

Unofficial fan project built around VALORANT Champions Tour clips. Not affiliated with or endorsed by Riot Games.
