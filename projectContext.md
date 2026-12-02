# Spring Back Logistics Hub — Project Context

## 1. Technology Stack

- **Backend:** Laravel 11, PHP 8.3
- **Frontend:** Next.js 16, React, TypeScript, Tailwind CSS
- **Database:** MySQL 8.4
- **Authentication:** Laravel Sanctum with role-based access
- **Infrastructure:** Docker, Docker Compose, DigitalOcean VPS, Nginx
- **POS Integration:** Dejavoo / iPOSpays FEED Webhooks
- **Notifications:** Gmail API, Laravel Queue Worker
- **Reports:** CSV and Excel (XLSX using OpenSpout)
- **UI:** Minimalist dashboard, Bento-style cards, Inter font, Lucide icons

**Project Locations:**

- Local Development: `F:\laravel\dejavoo`
- Production Server: `/opt/dejavoo`
- Live Website: https://hub.springbackrecyclingtn.com

## 2. Project Overview

Spring Back Logistics Hub is a custom logistics management web application developed for Spring Back Recycling, a mattress recycling company in Tennessee, USA.

The company operates seven mattress drop-off locations. Customers bring mattresses and pay through Dejavoo POS terminals.

Previously, the business owner manually reviewed payment transactions, calculated mattress quantities, tracked trailer pickups in spreadsheets, and coordinated with drivers.

The application automates this process by connecting POS transactions with trailer tracking, driver operations, warehouse confirmation, and reporting.

The goal is to reduce manual work and give the business real-time visibility into mattress collection across all locations.

## 3. Dejavoo POS Integration

The application receives payment information through the iPOSpays FEED webhook.

There are seven configured locations, each with two valid POS endpoints (physical P5 terminal and Cloud POS), totaling 14 terminal mappings.

When a customer makes a qualifying payment:

1. Dejavoo sends the transaction to Laravel through the FEED webhook.
2. The backend identifies the location using the registered terminal/TPN mapping.
3. The payment amount is converted into mattress-equivalent units using the location's configured price.
4. The units are added to that location's active trailer.
5. The dashboard updates the current trailer count.

The integration handles duplicate deliveries, refunds, voids, and supplementary updates to avoid incorrect mattress counts.

Ignored `U` requests and settlement notifications do not create additional mattress units.

## 4. Trailer Management

Each location has an active trailer that accumulates mattress units from POS transactions.

The application uses these operational thresholds:

- **60 units:** Approaching capacity; notification triggered.
- **70 units:** Ready for collection; notification triggered.
- **75+ units:** Over-target warning.

Trailer counts are not forcibly capped at 70.

When a driver swaps a trailer, the system closes the existing load, records the swap details, and starts a new active trailer from zero.

The previous trailer remains in Load History for warehouse confirmation and reporting.

## 5. Users and Main Workflows

The application supports three roles.

**Admin**

- Monitor all locations and active trailers.
- Manage locations, terminals, and users.
- View collection counts and transaction information.
- Make manual mattress-count adjustments.
- Manage driver assignments and routes.
- Review reports and system health.

**Driver**

- View available and assigned routes.
- Claim open routes.
- Record trailer swaps.
- View relevant collection information.

**Warehouse**

- View trailers awaiting confirmation.
- Enter actual mattress counts after unloading.
- Record differences between estimated and physical counts.

## 6. Reports and Monitoring

The application has one main Reports page containing four tabs:

1. **Collection:** Transaction totals, mattress units, location-wise breakdown, and collection trends.
2. **Transactions:** Actual payment records with filtering and transaction search.
3. **Trailer History:** Trailer activity, swap dates, operational counts, and warehouse confirmation.
4. **System Health & Issues:** FEED health status, last activity, and genuine processing errors.

Reports support date and location filtering, along with CSV and Excel downloads.

Technical notifications such as ignored `U` requests and settlement events are excluded from normal client-facing reports but can remain stored for internal auditing.

## 7. Notifications and System Health

The application uses Gmail-based email notifications for mattress collection milestones.

The system also monitors Dejavoo FEED activity so the Admin can identify potential processing problems.

FEED monitoring supports Healthy, Warning, and awaiting-first-transaction states.

Laravel queue workers handle background notification processing.

## 8. Deployment and Development

The application runs in Docker containers, with separate frontend, backend, queue-worker, and MySQL services.

Development is performed locally on Windows, and changes are committed to Git before deployment to the DigitalOcean production server.

Production uses:

`docker-compose.yml` and `docker-compose.server.yml`

The frontend runs a Next.js production build, while Laravel provides the backend API.

Database migrations must be checked whenever backend schema changes are deployed.

**Important:** Production contains real transaction and trailer records. Never reset the database or remove historical records during development or deployment.
