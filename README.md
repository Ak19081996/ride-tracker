# 🚗 Ride Tracker

A small app for logging car-pool rides to work: which day, morning or evening, and who joined.

- **Frontend:** Angular 22 + FullCalendar (`frontend/`)
- **Backend:** Java 21 + Spring Boot 3.5 REST API (`backend/`)
- **Database:** H2 file database by default (no install needed), PostgreSQL supported

| Login | Month | Week | Day | Add trip |
|---|---|---|---|---|
| ![](docs/screenshots/1-login.png) | ![](docs/screenshots/4-month.png) | ![](docs/screenshots/5-week.png) | ![](docs/screenshots/6-day.png) | ![](docs/screenshots/2-add-trip.png) |

## Features (v1)

- **Login page**: a single username and password, set in config. There's no sign-up.
- **Dashboard calendar**: Month, Week and Day views. Morning trips are orange 🌅 and evening trips are purple 🌙.
- **+ Add Trip**: pick the date and Morning or Evening, then type the names of people who joined.
  - Each name becomes a tag with an ✕ to remove it.
  - Past riders are suggested as you type.
  - Each date can have only one Morning and one Evening trip. Picking an existing one opens it for editing.
- **Edit / delete**: tap any trip on the calendar.

## Run it locally

You need **Java 21**, **Maven** and **Node.js 20+**.

### 1. Backend (http://localhost:8080)

```bash
cd backend
APP_USERNAME=me APP_PASSWORD=my-secret-password mvn spring-boot:run
```

Data is saved in `backend/data/` (H2 database file).

### 2. Frontend (http://localhost:4200)

```bash
cd frontend
npm install
npm start
```

Open http://localhost:4200 and log in with the username and password you set above.
`npm start` forwards `/api` calls to the backend (see `frontend/proxy.conf.json`).

## Configuration (backend environment variables)

| Variable | Default | What it is |
|---|---|---|
| `APP_USERNAME` | `admin` | Login username |
| `APP_PASSWORD` | `changeme` | Login password: **change it** |
| `APP_JWT_SECRET` | dev value | Secret for signing logins, at least 32 random characters: **change it in production** |
| `APP_TOKEN_DAYS` | `30` | How many days you stay logged in |
| `APP_ALLOWED_ORIGINS` | `http://localhost:4200` | Frontend URL(s), comma-separated |
| `SPRING_PROFILES_ACTIVE` | – | Set to `postgres` to use PostgreSQL |
| `DATABASE_URL` / `DATABASE_USERNAME` / `DATABASE_PASSWORD` | – | Database connection, as a JDBC URL |

### Using PostgreSQL

```bash
docker compose up -d            # local Postgres
cd backend
SPRING_PROFILES_ACTIVE=postgres mvn spring-boot:run
```

## API

All endpoints except login need `Authorization: Bearer <token>`.

| Method | Path | Body / params |
|---|---|---|
| POST | `/api/auth/login` | `{ "username", "password" }` → `{ token, expiresAt }` |
| GET | `/api/trips?from=2026-12-01&to=2026-12-31` | List trips in a date range |
| POST | `/api/trips` | `{ "date": "2026-12-17", "slot": "MORNING", "riders": ["Arun", "Priya"] }` |
| PUT | `/api/trips/{id}` | same as POST |
| DELETE | `/api/trips/{id}` | |
| GET | `/api/riders` | Everyone who has ridden (for suggestions) |

## Tests

```bash
cd backend && mvn test
```

## Use it on iPhone

Once it is hosted online, open the site in **Safari**, tap **Share → Add to Home Screen**.
It opens full-screen like an app.

## Roadmap

- Payments: record who paid how much and when
- Per-person view: rides since last payment
- WhatsApp reminder text
