# Top Deal Hub — Local Fedora Setup & Free Deployment Plan

## 1. Local Fedora Launch (4 Commands — Under 2 Minutes)

```bash
# 1. Create virtualenv and install Django 5 + DRF dependencies
python3 -m venv .venv && source .venv/bin/activate && pip install -r django_backend/requirements.txt

# 2. Run migrations and seed 18 El Shorouk units, 12 leads, 3 pending requests & SQC metrics
python django_backend/manage.py makemigrations core && python django_backend/manage.py migrate && python django_backend/manage.py seed_demo_data

# 3. Start Django REST API on port 8000
python django_backend/manage.py runserver 0.0.0.0:8000

# 4. In a second terminal, launch the React/Vite frontend pointed at Django
VITE_API_BASE_URL=http://127.0.0.1:8000 npm install && VITE_API_BASE_URL=http://127.0.0.1:8000 npm run dev
```

*(Note: When running without `VITE_API_BASE_URL`, `npm run dev` launches the bundled Express mirror API on port 3000 so the demo also works with zero Python setup.)*

---

## 2. Zero-Cost Production Deployment Plan ($0/month)

| Layer | Free Provider | Free Tier Specs | Setup Steps |
| :--- | :--- | :--- | :--- |
| **Frontend (React + Vite)** | **Vercel** or **Cloudflare Pages** | Unlimited static deploys, global CDN, custom HTTPS domain | Connect GitHub repo → Build command: `npm run build` → Output: `dist` → Set env `VITE_API_BASE_URL=https://topdeal-api.onrender.com` |
| **Backend (Django 5 + DRF)** | **PythonAnywhere** (no cold sleep) or **Render Web Service** | Free Python 3.12 WSGI hosting + HTTPS | Deploy `django_backend/`, run `manage.py migrate && manage.py seed_demo_data`, set `DJANGO_DEBUG=False`, `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, and `CORS_ALLOWED_ORIGINS` |
| **Database (Upgrade Path)** | **SQLite** (MVP) → **Neon / Supabase PostgreSQL** (Production) | 500 MB free Postgres with automatic backups | Swap `DATABASES["default"]` to `dj-database-url` when moving from CEO demo to live daily company operations |
| **Media & Photos** | **Cloudinary** (Free tier: 25 credits/mo) | Automatic WebP/AVIF resizing for unit galleries | Store uploaded El Shorouk unit photos in Cloudinary and save CDN URLs in `PropertyUnit.gallery_urls` |
