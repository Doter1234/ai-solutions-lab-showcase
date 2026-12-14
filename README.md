# Portfolio: Systems Analysis · 1C Integrations · AI Automation

[Русская версия](README.ru.md) · [Source of this page on GitHub](https://github.com/Doter1234/ai-solutions-lab-showcase)

**Systems Analyst (integrations and AI automation)**, open to remote work. I am moving into the role from frontend development (Vue, TypeScript).

The portfolio holds three working business systems for a small trading company:
- a **NestJS** integration hub with a **Nuxt 4** admin panel that connects an online shop to **1C:Enterprise**;
- supplier-document processing with **OCR and a human in the loop**;
- an **AI assistant over MCP** that can only propose changes.

Each system was built and checked end to end, and every result below says what it was verified against.

**Live demo:** [ai-lab-admin.onrender.com](https://ai-lab-admin.onrender.com) — the admin panel on a free cloud stand. The accounting system there is a **1C MOCK** (a test double), not real 1C; acceptance on real 1C is described in the case studies. Read-only sign-in: `demo@example.com` / `demo-viewer-2026` — the login page has a fill-in button («Подставить»); the panel is in Russian. The service sleeps when idle: the first load takes about a minute.

[![Integration Hub promo video, 49 seconds, no sound](screenshots/promo-poster.png)](video/promo.mp4)

**Video, 49 seconds, no sound, captions in Russian:** [a shop order, a 1C failure, a supplier invoice and the AI assistant](video/promo.mp4). The screens come from the demo stand with a **1C MOCK** and fictional data; one shot shows a training database on real 1C and is labelled as such.

> **What this is.**
> - **A personal portfolio project, not commercial work.** The company, products, documents and people are fictional.
> - **1C testing used a training 1C environment, not a commercial deployment.** It ran on the real 1C:Enterprise 8.5 platform with a training database.
> - **I directed the work** — requirements, architecture decisions, acceptance. The code was written by an AI agent (Claude Code) under written project rules: see [how the work was organised](docs/ai-assisted-delivery.md).
> - **What is here:** case studies, architecture, screenshots and selected code excerpts. The full working repository is private.

## The three cases

| Case | What it shows | Verified |
|---|---|---|
| [1. Online shop ↔ 1C through an Integration Hub](case-studies/01-integration-hub-1c.md) | NestJS backend: signed webhooks taken in exactly once, a transactional outbox with retries, idempotent writes to 1C, stock and prices from 1C, n8n alerts. Nuxt 4 admin panel with roles | Acceptance tests **on the real 1C:Enterprise 8.5 platform** (training environment): 4 → 8 → 17 → 20 scenarios; 250+ automated tests |
| [2. Supplier invoices → human review → 1C](case-studies/02-ai-document-processor.md) | OCR and rules, checks (tax ID, totals, VAT, duplicates), a review screen in the admin panel, AI suggestions that never change a document by themselves | Transfer to 1C accepted **on real 1C** (training environment, 20/20); suggestions measured in 3 runs on a synthetic set ([method](docs/evaluation.md)) |
| [3. AI assistant for operators (MCP)](case-studies/03-ai-business-assistant.md) | 17 MCP tools, the user's own permissions, changes only after an operator confirms in the admin panel, a journal, a sourced knowledge base | 50 automated tests; end to end with real Claude Code; demo data from a 1C test double |

![The assistant proposes, a person confirms](screenshots/assistant-pending.png)

## What is inside, technically
- **Backend (Node.js, NestJS, PostgreSQL, Drizzle ORM).**
  - Webhooks with HMAC signatures and replay protection, taken in exactly once.
  - A transactional outbox with retries.
  - A REST API with operator roles and sessions.
  - 138 unit and 96 end-to-end tests on a real PostgreSQL.
- **Frontend (Vue 3, Nuxt 4, TypeScript).**
  - An operator admin panel: orders, stock, problems with retry, webhooks, operation log, document review, decisions on assistant proposals.
  - Server routes act as a backend-for-frontend: the session token sits in an httpOnly cookie and writes require a CSRF header.
  - 25 Playwright UI tests against a running backend.
- **Integrations.** 1C:Enterprise (HTTP service, OData), n8n (Telegram, email), MCP for an AI client.
- **Engineering.** Docker Compose, a GitHub Actions pipeline per service (lint, typecheck, tests, build), secret scanning with gitleaks.

## Architecture in one picture

```
 Shop ──signed webhooks──► Integration Hub ──HTTP service + OData──► 1C:Enterprise 8.5
  ▲                        (NestJS, PostgreSQL,  ◄──change notifications──┘
  └──stock (webhooks)──────  outbox, retries)   ──► n8n → Telegram / email
                              ▲     ▲      ▲
 Admin panel (Nuxt 4) ────────┘     │      │ REST with the user's own token
          receipts approved by a    │      │
          person in the admin panel │      │
            Document Processor ◄────┴───── AI Assistant (MCP server) ◄── Claude Code
            (FastAPI, OCR, review)       (human confirmation, journal)
```

Details: [docs/architecture.md](docs/architecture.md).

## Key engineering decisions
- **The integration contract comes first.**
  - The 1C configuration, the Hub adapter and the 1C test double all implement one written contract.
  - Business logic depends only on an `AccountingGateway` port, so switching from the test double to real 1C is a configuration change.
  - [Code](https://github.com/Doter1234/ai-solutions-lab-showcase/blob/main/code/hub/accounting.port.ts).
- **Nothing is lost, nothing is duplicated.**
  - The sync task is written in the same transaction as the order.
  - Outages are retried with growing delays.
  - A rejection by 1C goes straight to "Problems" with the 1C message.
  - [Code](https://github.com/Doter1234/ai-solutions-lab-showcase/blob/main/code/hub/accounting-sync.handler.ts).
- **Idempotent writes to 1C.**
  - One `PUT` finds the document by the Hub id, then writes and posts it in a single 1C transaction. A repeat after a lost response lands on the same document.
  - Found on the real platform: the standard OData `PATCH` returns 405 there, so the contract moved to an HTTP service.
  - [1C code](https://github.com/Doter1234/ai-solutions-lab-showcase/blob/main/code/onec/hub-http-service.excerpt.bsl).
- **The browser never sees the token.**
  - Nuxt server routes proxy the API.
  - The session lives in an httpOnly, SameSite=Strict cookie.
  - Writes need a custom CSRF header.
  - [Server route](https://github.com/Doter1234/ai-solutions-lab-showcase/blob/main/code/admin/hub-proxy.excerpt.ts), [composable](https://github.com/Doter1234/ai-solutions-lab-showcase/blob/main/code/admin/useHub.ts), [Vue page](https://github.com/Doter1234/ai-solutions-lab-showcase/blob/main/code/admin/assistant-decisions.excerpt.vue).
- **A human decides.**
  - An approved document always names its reviewer; a database constraint enforces this.
  - The assistant's channel is refused for every decision endpoint.
  - [Code](https://github.com/Doter1234/ai-solutions-lab-showcase/blob/main/code/docproc/human-approval.excerpt.py).
- **Exactly-once confirmation.**
  - An action proposed by the assistant is locked with `FOR UPDATE` and runs with the confirming person's rights.
  - Two simultaneous confirmations give "done" and "already decided".
  - [Code](https://github.com/Doter1234/ai-solutions-lab-showcase/blob/main/code/assistant/decide.excerpt.py).
- **Measured, not estimated.**
  - OCR quality and AI suggestions were measured on fictional documents with known answers.
  - Every result states the set size and that it is not accuracy on real documents.

All excerpts with descriptions: [code/](https://github.com/Doter1234/ai-solutions-lab-showcase/tree/main/code).

## Stack
TypeScript, Vue 3, Nuxt 4, Node.js, NestJS, Drizzle ORM, PostgreSQL · Python 3.12, FastAPI, SQLAlchemy · 1C:Enterprise 8.5 (BSL, OData, HTTP services) · MCP, Claude Code · n8n · Tesseract OCR · Docker Compose · GitHub Actions, Playwright, gitleaks.

## About me
- **Commercial experience:** 4+ years of frontend development with Vue 3, Nuxt, TypeScript, REST APIs, SSR and Pinia. Details are in my CV.
- **This portfolio:** a personal project built with an AI agent under my direction. My part:
  - business requirements;
  - architecture decisions (integration contract, ports and adapters, BFF with httpOnly sessions, human in the loop);
  - organising AI-driven delivery and accepting the results.
- **Looking for:** a remote Systems Analyst role in integrations and AI automation. I have not held an analyst position yet; my development background helps me speak the same language as the team.

## Screenshots

| Screen | Source |
|---|---|
| [Sales orders created by the Hub](screenshots/onec-orders-from-hub.png), [products](screenshots/onec-products-demo.png) | **Real 1C:Enterprise 8.5, training environment**, fictional data. The banner "this version is for developers" is the platform's standard notice |
| [Overview](screenshots/admin-overview.png), [problems](screenshots/admin-problems.png), [shipped order](screenshots/admin-order-shipped.png), [stock by warehouse](screenshots/admin-products.png) | Hub admin panel (Nuxt 4), clean demo stack with a 1C test double |
| [Incoming documents](screenshots/docproc-documents.png), [approved document sent to 1C](screenshots/docproc-document-approved.png) | Demo stack with a 1C test double: the 1C document number shown comes from the double |
| [Proposals awaiting a decision](screenshots/assistant-pending.png), [assistant journal](screenshots/assistant-journal.png) | Demo stack with a 1C test double |
| [n8n alert flow](screenshots/n8n-alerts-workflow.png), [daily digest](screenshots/n8n-daily-report-workflow.png), [alert email](screenshots/n8n-alert-email-mailpit.png) | n8n on a test stand; the email was caught by Mailpit, a local test mail server |
