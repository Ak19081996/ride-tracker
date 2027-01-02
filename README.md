# 🚗 Ride Tracker

A small app for logging car-pool rides to work: which day, morning or evening, and who joined.

- **Frontend:** Angular 22 + FullCalendar (`frontend/`)
- **Backend:** Java 21 + Spring Boot 3.5 REST API (`backend/`)
- **Database:** H2 file database by default (no install needed), PostgreSQL supported

| Login | Month | Week | Day | Add trip |
|---|---|---|---|---|
| ![](docs/screenshots/1-login.png) | ![](docs/screenshots/4-month.png) | ![](docs/screenshots/5-week.png) | ![](docs/screenshots/6-day.png) | ![](docs/screenshots/2-add-trip.png) |

## Features (v1)

- **Login page** with **Create an account**: mobile number, username, password and confirm password. There's no minimum length; the limits are 255 characters for the username and 1000 for the password, which only protect the server. Usernames are not case-sensitive; passwords are.
- **Auto log out after 30 minutes idle**: with no taps, typing or scrolling for 30 minutes (including while the app is closed), you are logged out and the login page says why.
- **Each account sees only its own trips and riders.**
- **Quick Ride or WhatsApp**: a new trip starts as one Quick Ride rider, so most trips are just Save. Quick Ride riders pay in the Quick Ride app, so only a count is kept (no name or phone). Riders who joined on WhatsApp are added by name, with an optional phone, so you remember to collect from them.
- **Payments page**: every trip, newest first, grouped by date with Morning and Evening and how many rode. Each WhatsApp rider has a button: tap **Need to pay**, enter the amount received (₹100/₹110/₹120 quick picks; the last fare is pre-filled) and the date it came in, and they're marked **✓ Paid 🔒**. Paid is final: it can't be changed back by the user (the server refuses it too); only an admin can, from **Act as user**. Quick Ride riders show only as a count. Filter to **Need to pay** to see who still owes.
- **Remind to pay** (Payments and People pages): a **💬 Remind** button next to each red **Need to pay**, and **💬 Remind to pay** under each person who owes. The popup lists all of that person's unpaid rides and asks for the amount: **Total amount** (one figure), or **Rate per ride** with **Same amount for every ride** ticked (rides × rate is worked out) or unticked (one amount box per ride, added up). Then it opens WhatsApp to that person's number with the message typed: the dates, the amounts, the total and your registered mobile number to pay to. You tap Send in WhatsApp. The button is grey for people with no phone number.
- **Payment colours** on the calendar, the Payments page and the People page: red = ride taken, not paid; green = paid; yellow = ride not taken yet (a morning ride counts as taken from 10 AM, an evening ride from 7 PM); grey = Quick Ride.
- **People page**: tap **＋ Add person** to save a name and phone number; search, edit, or remove someone (past trips keep their name). Shows each person's rides and how many they still owe. Tap the red **N to pay ›** to mark rides paid: **Mark all** is ticked by default and takes one total amount (shared across the rides); untick it to pick the dates and enter an amount for each. In Add Trip → WhatsApp, tap saved people to add them, or add someone new (with "Also save to People").
- **💵 Tracker**: the money you've received. A green card shows this month's total, rides and people; below, payments grouped by the day received (tap one to see each ride's amount). Filters: **This month** (1st to today, the default), **Last month**, **All** and **Custom** (from/to dates), each with its total. Rides marked paid before amounts were recorded appear under **Paid earlier · amount not recorded**: tap **+ Add amount** to enter what they paid (the date defaults to the ride's date).
- **Admin and normal users (role-based, Spring Security)**: every account is `ADMIN` or `USER`. The ready-made admin comes from `APP_USERNAME` / `APP_PASSWORD` (created on first start; its password is set only then, so a password changed in the app is kept). The admin has two tabs, **Users** and **Act as user** (no Calendar, Payments or People; opening those sends them back to Users). Users: list every account, add users and set a new password for anyone. Act as user: pick a user and get the same calendar and day details as that user, without the time limits: add, edit, move and delete any ride, past or future; take off a rider who has paid (after a warning; their recorded payment goes too); delete a paid ride; mark people paid with the amount, or **↩ Mark not paid** (tap twice). Passwords are stored as one-way hashes, so nobody can read them, only reset them. Normal users sign up on the login page, see Calendar, Payments and People, and only their own data. `/api/admin/**` is restricted to `ROLE_ADMIN`; the role is read from the database on every request, so changes apply at once.
- The `APP_USERNAME` / `APP_PASSWORD` account is created on startup if it's missing, and its password is updated if you change `APP_PASSWORD`.
- **Dashboard calendar**: Month, Week and Day views (switch only with the Month / Week / Day buttons). Morning rides are orange 🌅 and evening rides are purple 🌙, each as its own block. In Month view a block shows how many rode, then each rider's first letter coloured by payment (Q = Quick Ride); Week view shows every name with its dot; Day view adds phone numbers and status.
- **Look**: a white top bar with the app icon, the page name and your initials (tap them for **Log out**), and iPhone-style tabs at the bottom (Calendar, Payments, People, Tracker; admins get Users and Act as user). The Calendar opens with this month's money (₹ received, rides still to collect) and a yellow **＋ Add trip**; in Month view each ride is a small ☀ (morning) or ☾ (evening) with riders' first letters coloured by payment.
- **Time limits (India time)**: a morning ride can be added or changed until **1 PM** on its day and an evening ride until **8 PM**; after that the slot shows **🔒 Time passed**. Past days are locked (**🔒 Past**): no adding, editing, dragging or deleting, though you can still mark people as paid. The server enforces this too (403). Admins aren't limited.
- **Day details**: tap any day (or ride) and its Morning and Evening rides show below the calendar (today's to start with), with every rider's payment status; tap a red **Not paid ›** to mark them paid with the amount. **✎ Edit** opens that ride; a missing one shows **+ Add morning ride** / **+ Add evening ride**.
- **Drag to move**: in Month and Week views, press and hold a ride and drag it to another day. Only that ride moves (it stays Morning or Evening, with its riders and payments). A message offers **Undo**; a day that already has that ride is refused.
- **Share seats on WhatsApp**: in the day details, **📢 Share seats** (next to a ride or an empty slot) (today and later days only; past days show "not for past days") drafts a "seats available" message for **Morning**, **Evening** or **Both** (going and return in one message). From/To default to Panavally → Infopark Phase 1 in the morning and back in the evening, leaving at 8:00 AM and 4:00 PM; all of them can be edited (⇅ swaps) and are remembered on that phone. Seats start at 3 minus the people already on that ride, whose first letters are shown. Leaving time and seats can each be left out. **Send to Cherthala CarPoolers 2026** opens WhatsApp's Send to list with the message typed: pick the group and tap Send. If you have the group's invite link (only group admins may be able to get one), save it in the popup and the button opens the group directly with the message copied to paste.
- **+ Add Trip**: pick the date and Morning or Evening, then type the names of people who joined.
  - Each name becomes a tag with an ✕ to remove it.
  - Add an optional **phone number** for each person. It's saved with that person and filled in next time; tap a name tag to change it.
  - Past riders are suggested as you type.
  - Each date can have only one Morning and one Evening trip. Picking an existing one opens it for editing.
- **Edit / delete**: tap a day, then ✎ Edit on the ride. A rider who has paid is shown as **🔒 name · paid** and can't be removed, and a ride someone has paid for can't be deleted.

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

## Hosted copy on claude.ai

`npm run build:claude` (in `frontend/`) builds a version of the same Angular app that runs as a
private Claude artifact: Claude handles sign-in, and trips are saved in the artifact's own storage
(`frontend/src/app/core/claude-db-trip.service.ts`) instead of the Java API. Only the artifact's
owner can read or change the trips.

## Put it online (free): Neon + Render

The app runs as **one service**: the Angular screens are bundled inside the Java server (see `Dockerfile`).
Your data lives in a free **Neon** PostgreSQL database, so it isn't lost when the server restarts.

### Step 1: Create the database on Neon (about 3 minutes)
1. Sign up at https://neon.tech (you can use **Continue with GitHub**).
2. Create a project named `ride-tracker`. For region, pick **Asia Pacific (Singapore)**, the closest to Kochi.
3. On the project dashboard, click **Connect** and copy the connection string. It looks like
   `postgresql://neondb_owner:xxxx@ep-xxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`

### Step 2: Deploy on Render (about 5 minutes)
1. Sign up at https://render.com with **GitHub**.
2. Click **New → Blueprint** and pick the `ride-tracker` repository. Render reads `render.yaml`.
3. Fill in the three values it asks for:
   - `APP_USERNAME`: the username you want to log in with
   - `APP_PASSWORD`: a strong password
   - `DATABASE_URL`: the Neon connection string from Step 1
4. Click **Deploy Blueprint**. The first build takes about 5–8 minutes.
5. When it shows **Live**, open the URL, e.g. `https://ride-tracker-xxxx.onrender.com`.

> **`DATABASE_URL` is required on Render.** Render wipes the server's own disk on every deploy, so without
> it every account, trip and payment would be lost. The app now refuses to start on Render without it
> (Render then keeps the previous version running), and `/api/health` shows `"database": "postgresql"`
> when data is being kept.

### Step 3: Add it to your iPhone
Open the Render URL in **Safari** → tap **Share** → **Add to Home Screen**.

**Free plan notes**
- Render's free plan puts an app to sleep after 15 minutes without visits. To keep it **available all the time**, the app visits its own address every 10 minutes (`KeepAwake.java`, on Render only; set `APP_KEEP_AWAKE=false` to turn it off), and the **Keep app awake** GitHub Action visits it every 10 minutes as a backup. Running all month uses about 744 of the free plan's 750 monthly hours, so keep this the only free service in the Render workspace.
- If it ever shows **502 Bad Gateway** for more than a minute, open Render → ride-tracker → **Manual Deploy → Deploy latest commit**.
- Every time you push to `main` on GitHub, Render redeploys automatically.

## Configuration (backend environment variables)

| Variable | Default | What it is |
|---|---|---|
| `APP_USERNAME` | `admin` | Username of the ready-made **admin** account (created on first start) |
| `APP_PASSWORD` | (none) | Its first password. Without it no admin is created. Change it later on the Admin page |
| `APP_JWT_SECRET` | dev value | Secret for signing logins, at least 32 random characters: **change it in production** |
| `APP_TOKEN_DAYS` | `30` | How many days you stay logged in |
| `APP_ALLOWED_ORIGINS` | `http://localhost:4200` | Frontend URL(s), comma-separated |
| `DATABASE_URL` | local H2 file | Database. Accepts a `postgresql://user:pass@host/db` link (Neon, Render, Supabase) or a `jdbc:` URL |
| `DATABASE_USERNAME` / `DATABASE_PASSWORD` | – | Only needed with a `jdbc:` URL |
| `SPRING_PROFILES_ACTIVE` | – | Set to `postgres` to use the local Docker PostgreSQL below |

### Using PostgreSQL

```bash
docker compose up -d            # local Postgres
cd backend
SPRING_PROFILES_ACTIVE=postgres mvn spring-boot:run
```

## API

All endpoints except login and register need `Authorization: Bearer <token>`.

| Method | Path | Body / params |
|---|---|---|
| POST | `/api/auth/login` | `{ "username", "password" }` → `{ token, expiresAt, username }` |
| POST | `/api/auth/register` | `{ "mobile", "username", "password", "confirmPassword" }` → `201` with `{ token, expiresAt, username }`; `409` if the username is taken |
| GET | `/api/auth/me` | `{ username, mobile, role }` of the logged-in account |
| POST/PUT/DELETE | `/api/admin/users/{id}/trips[/{tripId}[/move]]` | Admins only: add, edit, move or delete any of that user's rides, past ones too |
| POST | `/api/admin/users/{id}/payments` | Admins only: mark that user's rides paid with the amount |
| GET | `/api/admin/users` | Admins only: every account with role, mobile, join date, trip and people counts (never passwords) |
| POST | `/api/admin/users` | Admins only: `{ "username", "mobile", "password", "role" }` |
| PUT | `/api/admin/users/{id}/password` | Admins only: `{ "password", "confirmPassword" }` |
| PUT | `/api/admin/users/{id}/role` | Admins only: `{ "role": "ADMIN" \| "USER" }` (not your own) |
| DELETE | `/api/admin/users/{id}` | Admins only: delete an account and all its data (not your own) |
| GET | `/api/trips?from=2026-12-01&to=2026-12-31` | List trips in a date range |
| POST | `/api/trips` | `{ "date": "2026-12-17", "slot": "MORNING", "quickRide": 1, "riders": [{ "name": "Arun", "phone": "+91 98470 12345" }, { "name": "Priya" }] }`. `quickRide` (0–20) counts Quick Ride riders; `riders` are the WhatsApp riders. A trip needs at least one of either. Plain names like `"riders": ["Arun"]` also work. A rider can carry `"save": false` to leave them out of the People list |
| PUT | `/api/trips/{id}` | same as POST |
| DELETE | `/api/trips/{id}` | |
| PUT | `/api/trips/{id}/move` | `{ "date" }`: move a trip to another day, keeping riders, slot and payments (409 if that day already has that slot) |
| PUT | `/api/trips/{id}/paid` | `{ "name": "Arun", "paid": true }`: mark a WhatsApp rider on that trip as paid (or `false` for need to pay). Trips include `paid` for each rider |
| POST | `/api/payments` | `{ "receivedOn": "2026-12-21", "items": [{ "tripId": 5, "name": "Athira", "amount": 100 }] }`: mark rides paid with the amount received (409 if an amount is already recorded for that ride) |
| GET | `/api/payments?from=&to=` | Payments received in that date range, newest first |
| GET | `/api/payments/unrecorded` | Paid rides that have no amount yet |
| GET | `/api/riders` | Saved people (the People list), A to Z |
| POST | `/api/riders` | `{ "name", "phone" }`: save a person (`409` if the name is already saved) |
| PUT | `/api/riders/{id}` | `{ "name", "phone" }`: rename or change the phone (the new name shows on past trips) |
| DELETE | `/api/riders/{id}` | Remove from the People list; past trips keep the name |

## Tests

```bash
cd backend && mvn test
```

## Roadmap

- Per-person view: rides since last payment

## Ride history and Send QR

- **History** tab: your rides between two dates (This month, Last month or Custom), with who rode,
  what each person paid, and totals. Type a name to see one person's rides. Admins see the same for a
  user in **Act as user → 🕘 Ride history**.
- **▦ Send QR** (People and Payments, next to Remind to pay): shares your UPI QR picture with a message
  and the amount through the phone's share menu (pick WhatsApp, then the person).
- **▦ My UPI QR** (tap your initials): add, replace or remove the QR picture. It's stored on your account
  and only you can see it.

| API | What it does |
| --- | --- |
| `GET /api/payments/rides?from&to` | Payments for rides dated in that range (Ride history) |
| `GET/PUT/DELETE /api/account/qr` | Your UPI QR picture (PUT the PNG/JPEG itself as the body) |
| `GET /api/admin/users/{id}/payments/rides?from&to` | A user's ride payments, for admins |

## Message riders

Under each ride today or later: **💬 Message riders**. Pick a ready message (morning and evening sets),
type your own (⭐ save it as a quick message for next time), add **📌 where I am now** (a Google Maps link),
or **📍 share live location** (opens the chat; you start live location in WhatsApp: + → Location →
Share Live Location). Send to each rider's WhatsApp, or post once in the carpool group.

## Seat requests

Riders ask for a seat through your link, with no app or account, and you add them with one tap.

- **Your link:** account menu → 🙋 Seat request link. Turn requests on or off, copy or share the link, and set the seats in your car. **Make a new link** stops the old one at once.
- **Share seats (optional):** tick **🙋 Add my seat request link** to put "Ask for a seat" and the link at the end of the message. The link carries the ride being shared (`?day=2027-01-03&rides=m`, `e` or `b`), and sending or copying the message opens that ride for requests. The tick is remembered on your phone.
- **Only planned rides:** riders can ask only for rides on your calendar or shared with the link, from today to 14 days ahead. A day typed into the link by hand, or any other day, can't be asked for.
- **Rider's page** (`/ride/<code>`): name, WhatsApp number (required), the shared ride first (already picked), then your other planned rides, with seats left or Full (the same 1 PM / 8 PM cut-offs as yours), and an optional pickup spot. A shared ride that has closed or passed is explained. The page never shows other riders' names. On the same phone the rider sees each request as Waiting, Confirmed or Not this time, and can cancel one that's waiting. Once confirmed, your number appears with Call and WhatsApp buttons.
- **Your side:** a yellow banner on the Calendar when requests are waiting (checked every minute while the app is open), and 🙋 on the ride. **✓ Add to ride** puts the rider on the ride (creating it if needed) and in People; a full ride asks for a second tap. **✕ Decline** shows "Not this time" to the rider.
- **WhatsApp confirmation (optional):** with **💬 Send a WhatsApp confirmation when I add someone** ticked, each added rider gets a **Tell … on WhatsApp** button. It opens the chat with the ride, pickup, time and your number ready; you tap Send in WhatsApp.
- **People matching:** the same number means the same saved person, and their saved name and number are kept. A new number with a saved person's name is saved as a new person, "Name (last 4 digits)", unless you tick "This is my saved …".
- **Protection:** a random 22-character link code; 20 requests an hour from one network and 60 an hour per link; at most 40 waiting requests; a hidden field that catches spam bots. Seat requests are not in the claude.ai build.

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/api/public/ride/{code}?client=&day=&rides=` | anyone | The shared ride, other planned rides, and this phone's requests |
| POST | `/api/public/ride/{code}/requests` | anyone | Ask for one or more rides |
| DELETE | `/api/public/ride/{code}/requests/{id}?client=` | anyone | Cancel your own waiting request |
| GET | `/api/seat-requests` · `/count` | driver | Waiting and recently answered requests |
| POST | `/api/seat-requests/{id}/accept?force=&same=` · `/decline` | driver | Add to the ride, or decline |
| GET · PUT | `/api/seat-requests/link` | driver | The link and its settings |
| POST | `/api/seat-requests/link/new` | driver | Make a new link |
| POST | `/api/seat-requests/shared` | driver | Open a ride for requests: `{ "date", "slots": ["MORNING"] }` |

## Money cards: who paid and who needs to pay

The two money cards on the Calendar follow the month on screen and can be tapped. The To collect card shows only totals (rides and people), no names.

- **Received:** each person with the rides they paid for (date, morning or evening), the amount and the date it was received. It counts by ride date, so a December ride paid in January is under December. Quick Ride riders aren't listed.
- **To collect:** each person with their unpaid rides that have already happened (long lists fold after 3), and for each person **💬 Remind to pay** (the same reminder as on People), **▦ Send QR**, and a green WhatsApp chat button. Someone with no saved number gets a hint to add it in People.
