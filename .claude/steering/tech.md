---
inclusion: always
title: "Tech Stack"
description: "Frameworks, libraries, tools, and technical constraints. Always loaded."
---

# Tech Stack

## Language & runtime

- **Language**: TypeScript
- **Runtime**: Node.js 20
- **Package manager**: pnpm (assumed — confirm if npm/yarn)

## Frameworks

- **Backend**: Express (microservices: api-gateway, third-party-service port 3015, storage-service)
- **Frontend**: none (backend API only)
- **ORM / DB client**: TBD (likely Prisma or Knex — confirm)

## Testing

- **Unit**: Jest
- **E2E / API**: Playwright (API mode) + REST client tests
- **PBT**: fast-check

## Code style enforced

- Linter: ESLint
- Formatter: Prettier
- Rule: No `any` in TypeScript. Argon2 for password/secret hashing.

## Key conventions

- Auth: JWT (2h expiry, `account` + `sub` claims), `Authorization: Bearer <jwt>` for protected routes
- API keys: `tpk_` prefix, Argon2-hashed in `third_party.api_keys`, sent as `Authorization: ApiKey tpk_…`
- Correlation IDs: gateway sets `X-Correlation-ID` on every proxied request
- Error format: `{ "error": { "code": "SCREAMING_SNAKE", "message": "..." } }` (third-party-service) / `{ "success": false, "error": "...", "code": "..." }` (storage-service legacy)
- ZKP: profile must have `zkp_setup_completed = true` before accessing subscriptions/api-keys endpoints

## Banned patterns

- Never store raw API key secrets — always hash with Argon2 before persisting
- Never log JWT payloads or API key secrets
- Never store secrets in code — always read from process.env

## Infrastructure

- **Database**: PostgreSQL (schema `third_party`, tables: `api_keys`, profiles)
- **Cache**: Redis (rate limiting, 60-second sliding window; in-memory fallback)
- **Queue**: none (Stripe events handled via webhook)
- **Networking**: Docker internal network (`http://third-party-service:3015/internal` for service-to-service)
- **Payments**: Stripe webhooks (`stripe-signature` header verification)
- **CI**: TBD
