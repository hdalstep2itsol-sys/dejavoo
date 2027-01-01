# Spring Back Logistics Hub — Developer Guide

## 1. Project Overview

Spring Back Logistics Hub is a logistics management web application developed for **Spring Back Recycling**, a mattress recycling company in Tennessee, USA.

The application connects Dejavoo POS transactions with mattress collection and trailer tracking across seven locations.

It helps the business owner, drivers, and warehouse staff manage daily operations without manually calculating mattress counts or maintaining spreadsheets.

**Main workflow:**

Customer Payment → Dejavoo POS → Laravel API → Mattress Count → Trailer Tracking → Driver Pickup → Warehouse Confirmation

The application also provides operational reports, email notifications, and system health monitoring.

## 2. Technology Stack

| Component                | Technology                      |
| ------------------------ | ------------------------------- |
| Frontend                 | Next.js 16 + React + TypeScript |
| Styling                  | Tailwind CSS + Custom CSS       |
| Backend                  | Laravel 11 + PHP 8.3            |
| Database                 | MySQL 8.4                       |
| Authentication           | Laravel Sanctum                 |
| POS Integration          | Dejavoo / iPOSpays FEED         |
| Background Processing    | Laravel Queue Worker            |
| Notifications            | Gmail API                       |
| Excel Export             | OpenSpout                       |
| Development & Deployment | Docker Compose                  |
| Hosting                  | DigitalOcean VPS                |
| Web Server               | Nginx                           |

## 3. Architecture & Folder Structure

The application has separate frontend and backend services connected through APIs.

```text
dejavoo/
├── frontend/
│   ├── src/
│   │   ├── app/          # Pages and routes
│   │   ├── auth/         # Authentication
│   │   ├── locations/    # Location features
│   │   ├── driver/       # Driver features
│   │   ├── warehouse/    # Warehouse features
│   │   ├── reports/      # Reporting interface
│   │   └── design/       # Shared UI styling
│   └── package.json
│
├── backend/
│   ├── app/              # Laravel application logic
│   ├── routes/           # API routes
│   ├── database/
│   │   └── migrations/   # Database changes
│   └── tests/            # Backend tests
│
├── docker/               # Docker configuration
├── docker-compose.yml
└── docker-compose.server.yml  # Production only
```

The server override is private to production and is not required for local development.

**Application flow:**

Dejavoo POS → Laravel FEED Webhook → MySQL → Next.js Dashboard

**Background processing:**

Laravel Backend → Queue Worker → Email Notifications

## 4. Main Features & Business Logic

### Dejavoo POS Integration

The system receives transactions through:

`/api/webhooks/ipospays/feed`

- Seven business locations are configured.
- Each location supports physical P5 and Cloud POS endpoints, totaling 14 verified mappings.
- The backend identifies locations using TPN and terminal information.
- Qualifying payments are converted into mattress-equivalent units.
- Duplicate webhook deliveries must not create duplicate mattress counts.
- Refunds and voids adjust counts using the existing signed unit rules.
- Ignored `U` updates and Settlement notifications do not increase mattress counts.

### Trailer Tracking

An Owner/Admin initializes each location's active trailer with its actual start time.

- At 60 mattress units, the trailer is approaching collection.
- At 70 units, it is ready for collection.
- At 75 or more units, it is over the target.
- Counts are not forcibly capped.
- A driver swap closes the current load and starts a new load from zero.
- Old trailer records remain available in Load History.

### Historical Forecast Locations

East Center, Harding, and Omohundro use imported `forecast_observations` instead of POS transactions. Forecast counts, ranges, readiness dates, and 60/70 alerts are estimates, never confirmed mattress counts. The scheduler evaluates active forecast loads every 15 minutes; dashboard data refreshes every minute. Swapping stores the estimate at swap time while a replacement load starts at zero; warehouse staff still record the separate physical count. Confirmed Forecast loads automatically contribute their physical count divided by their actual start-to-swap duration to later forecasts; estimates never become training data. The completed load is the learning record, so a corrected warehouse count is reflected without a duplicate observation and the original swap snapshot remains unchanged. At least 12 valid collection intervals over 90 days, or at least three confirmed loads, are required before an estimate is shown. Admin Reports → Forecast Performance compares saved predictions with confirmations and shows MAE/WAPE only where both exist; WAPE is unavailable when confirmed totals are zero. Date-only observations use `FORECAST_TIMEZONE` (default `America/Chicago`). Run `docker compose exec -T backend php artisan forecast:backtest` for a read-only rolling historical check. The scheduler runs as the `scheduler` Compose service and needs the existing queue worker for email delivery.

### User Roles

**Admin:** Manage locations, users, terminals, routes, adjustments, reports, and system monitoring.

**Driver:** View routes, claim available routes, and record trailer swaps.

**Warehouse:** Confirm actual mattress counts after trailers are unloaded.

### Reports

The Reports page contains four tabs:

1. Collection — Location-wise transactions, mattress units, and trends.
2. Transactions — Payment records and transaction search.
3. Trailer History — Trailer cycles, swaps, and warehouse counts.
4. System Health & Issues — FEED status and genuine processing errors.

CSV and Excel exports are supported.

## 5. Fresh Local Setup

**Requirements:** Git, Docker Desktop, and Docker Compose.

All commands run from the project root.

### Step 1 — Clone the repository

```powershell
git clone <repository-url>
cd dejavoo
```

### Step 2 — Configure environment

Review the project's environment example files and Docker Compose configuration.

Create the required local `.env` files and configure database, application, authentication, and integration settings.

Never commit real passwords, API keys, or webhook credentials.

### Step 3 — Start Docker services

```powershell
docker compose up -d --build
```

### Step 4 — Run database migrations

```powershell
docker compose exec -T backend php artisan migrate:status
docker compose exec -T backend php artisan migrate
```

For a completely new installation, follow the repository's approved initialization and user-creation procedure.

### Step 5 — Open the application

Frontend:

http://localhost:3000

The backend API runs through the Docker configuration.

## 6. Daily Development Commands

| Task               | Command                                                     |
| ------------------ | ----------------------------------------------------------- |
| Start containers   | `docker compose up -d`                                      |
| Stop containers    | `docker compose down`                                       |
| View containers    | `docker compose ps`                                         |
| View logs          | `docker compose logs --tail=100`                            |
| Restart frontend   | `docker compose restart frontend`                           |
| Restart backend    | `docker compose restart backend`                            |
| Check migrations   | `docker compose exec -T backend php artisan migrate:status` |
| Apply migrations   | `docker compose exec -T backend php artisan migrate`        |
| Run backend tests  | `docker compose exec -T backend php artisan test`           |
| View frontend logs | `docker compose logs --tail=100 frontend`                   |

Source changes normally reload in the local development environment.

Rebuild when Docker configuration or installed dependencies change.

## 7. Updating Your Local Project

When new code is available:

```powershell
git status
git pull --ff-only origin main
docker compose up -d
```

If database migrations were added:

```powershell
docker compose exec -T backend php artisan migrate:status
docker compose exec -T backend php artisan migrate
```

If dependencies or Docker configuration changed, rebuild the affected services.

Never reset the database just to apply an update.

## 8. Production Deployment

**Production URL:**

https://hub.springbackrecyclingtn.com

**Server project directory:**

`/opt/dejavoo`

Production uses both Compose files:

```bash
docker-compose.yml
docker-compose.server.yml
```

### Pull the latest code

```bash
cd /opt/dejavoo
git pull --ff-only origin main
```

### Update backend and frontend

```bash
docker compose -f docker-compose.yml -f docker-compose.server.yml up -d --build --no-deps backend frontend
```

If queue-worker code or dependencies changed, deploy that service too.

### Database migrations

Before applying a production migration, review pending changes and confirm a usable database backup exists.

```bash
docker compose -f docker-compose.yml -f docker-compose.server.yml exec -T backend php artisan migrate:status
```

After reviewing the pending migrations:

```bash
docker compose -f docker-compose.yml -f docker-compose.server.yml exec -T backend php artisan migrate --force
```

### Check deployment

```bash
docker compose -f docker-compose.yml -f docker-compose.server.yml ps
```

```bash
docker compose -f docker-compose.yml -f docker-compose.server.yml logs --tail=100 frontend backend
```

The frontend must successfully complete its Next.js production build and start.

## 9. Development Rules

- Preserve existing transactions, trailer history, warehouse counts, and adjustments.
- Never run `migrate:fresh` or delete MySQL volumes on production.
- Create a new migration for every database schema change.
- Maintain existing POS transaction deduplication and mattress calculation rules.
- Never count ignored `U` or Settlement notifications as new mattress transactions.
- Keep FEED credentials and sensitive information out of frontend code.
- Preserve role-based authentication and authorization.
- Keep frontend design consistent with the existing Spring Back theme.
- Ensure desktop and mobile responsiveness.
- Run relevant tests before committing changes.
- Do not push or deploy without approval.

## 10. Current Status & Future Development

The core application, POS integration, trailer workflows, driver and warehouse modules, notifications, and reporting system are implemented.

The application is deployed and undergoing ongoing UI improvements, testing, and maintenance.

**Future development:** Predictive trailer forecasting.

Phase 2A stores historical `INCOMING` observations separately in `forecast_observations`.
Existing locations remain Live; East Center, Harding, and Omohundro are Forecast
locations with a 70-unit target. Forecast locations do not receive POS terminals
or payment transactions; they do use the normal driver, swap, and warehouse load workflow. Their `unit_price` is `0.00`
because the existing location schema requires a decimal price; it is not a POS price.

After applying the additive migration, import a local copy of the source workbook:

```bash
cd backend
php artisan forecast:import-incoming "/path/to/SPRING BACK LOG.xlsx"
```

The command reads only the `INCOMING` sheet. It is repeatable: source sheet/row
identity prevents duplicate imports, and changed source rows are flagged for review.
Rows with uncertain location, date, time, or quantity are retained with a
`review_reason`; a missing time remains null. The workbook itself is not committed.
The importer itself does not calculate forecasts. Keep the workbook outside Git and make it available inside the backend container when importing on the server.

Historical transaction times, mattress counts, trailer cycles, and warehouse confirmations will help estimate when trailers are likely to reach collection readiness.

Forecasting should be developed without changing historical data or existing operational calculations.
