# Фрагменты кода / Code excerpts

Файлы скопированы из рабочего (приватного) репозитория без изменений. Там, где в имени файла есть `.excerpt`, оставлены только нужные части, а пропуски отмечены `…`. Код написан AI-агентом (Claude Code) по моим требованиям и принят мной.

Files are copied unchanged from the private working repository. Files with `.excerpt` in the name keep only the relevant parts, and gaps are marked `…`. The code was written by an AI agent (Claude Code) to my requirements and accepted by me.

| Файл / File | Что показывает / What it shows |
|---|---|
| [admin/hub-proxy.excerpt.ts](admin/hub-proxy.excerpt.ts) | **Nuxt BFF**: серверный маршрут проксирует API Hub; токен сессии в httpOnly-cookie, запись — только с CSRF-заголовком. / **Nuxt BFF**: a server route proxies the Hub API; the session token is in an httpOnly cookie, writes need a CSRF header. |
| [admin/useHub.ts](admin/useHub.ts) | **Composable**: чтение с реактивными фильтрами, действия с уведомлением, выход при истёкшей сессии. / **Composable**: reads with reactive filters, actions with a toast, sign-out on an expired session. |
| [admin/assistant-decisions.excerpt.vue](admin/assistant-decisions.excerpt.vue) | **Страница Vue** (Nuxt UI): предложения ассистента, «Подтвердить» и «Отклонить» с правами оператора. / **Vue page** (Nuxt UI): assistant proposals, confirm and reject with operator rights. |
| [hub/accounting.port.ts](hub/accounting.port.ts) | **Порт** между бизнес-логикой и учётной системой: контракт идемпотентности; ошибка, которая отличает «повторить» от «отказано». / The **port** between business logic and the accounting system: the idempotency contract and an error type that separates "retry" from "rejected". |
| [hub/accounting-sync.handler.ts](hub/accounting-sync.handler.ts) | **Политика синхронизации** поверх transactional outbox: повторы, отказ без повтора, статус заказа, журнал, оповещение оператора — в одной транзакции со статусом. / The **sync policy** on a transactional outbox: retries, no-retry rejections, order status, operation log, operator alert committed with the status. |
| [hub/onec-order.gateway.ts](hub/onec-order.gateway.ts) | **Адаптер 1С**: справочники по OData, документ — идемпотентным `PUT` в HTTP-сервис, отгрузка и поступления. / The **1C adapter**: catalogs over OData, the document via an idempotent `PUT` to an HTTP service, shipments and receipts. |
| [onec/hub-http-service.excerpt.bsl](onec/hub-http-service.excerpt.bsl) | **Сторона 1С** (BSL): поиск по идентификатору Hub, запись и проведение в одной транзакции под блокировкой, ошибки проверки заполнения → 422. / The **1C side** (BSL): lookup by Hub id, write and post in one locked transaction, validation errors → 422. |
| [docproc/human-approval.excerpt.py](docproc/human-approval.excerpt.py) | **Решает только человек**: отказ каналу ассистента, повторные проверки перед утверждением, ограничение в базе данных. / **Only a person decides**: the assistant channel is refused, checks re-run before approval, a database constraint. |
| [assistant/decide.excerpt.py](assistant/decide.excerpt.py) | **Подтверждение ровно один раз**: блокировка строки, срок решения, выполнение с правами подтвердившего, журнал. / **Exactly-once confirmation**: row lock, decision deadline, execution with the confirmer's rights, journal. |
