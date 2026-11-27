# Архитектура / Architecture

[Русский](#русский) · [English](#english)

## Русский

### Компоненты

| Компонент | Технологии | Назначение |
|---|---|---|
| **Integration Hub** | TypeScript, NestJS, Drizzle ORM, PostgreSQL | Центральная точка интеграции: вебхуки магазина, заказы, синхронизация с 1С, справочники и остатки, отгрузки, склады, CSV/Excel, журнал операций, роли операторов |
| **Админ-панель** | Nuxt 4 (серверная прослойка, токен в httpOnly-cookie) | Экраны операторов: заказы, остатки, проблемы с повтором, вебхуки, журнал, входящие документы, решения по предложениям ассистента |
| **1С:Предприятие 8.5** | BSL, HTTP-сервис, OData, регистры, регламентное задание | Учётная система. Учебная конфигурация: справочники, «Заказ покупателя», «Реализация товаров», «Поступление товаров», регистры остатков и цен, очередь уведомлений в Hub |
| **AI Document Processor** | Python, FastAPI, SQLAlchemy, pdfplumber, Tesseract | Приём PDF, сканов и фото, OCR, поля по правилам, проверки, передача утверждённого документа в Hub |
| **AI Business Assistant** | Python, FastAPI, MCP Python SDK | MCP-сервер для Claude Code: чтение данных Hub и документов, предложения изменений, журнал, база знаний |
| **n8n** | n8n | Оповещения операторов (Telegram, email) и ежедневная сводка |

Модульный монолит на каждый сервис, один PostgreSQL с отдельными базами, Docker Compose, CI в GitHub Actions на каждый сервис.

### Потоки данных
1. **Заказ магазина → 1С** (контракт 1.1).
   - Вебхук с подписью (Standard Webhooks, HMAC, защита от повтора) → проверка схемы и сумм.
   - Заказ и задача синхронизации пишутся в одной транзакции (transactional outbox).
   - Адаптер ищет товары по артикулу и контрагента — по почте, телефону или имени, затем `PUT /hs/hub/orders/{id}`: 1С записывает и проводит документ.
   - Отмена заказа → пометка удаления.
2. **Остатки и цены 1С → Hub → магазин** (контракт 2.x).
   - Движения регистров 1С кладут событие в очередь 1С в той же транзакции; регламентное задание отправляет его в Hub.
   - Hub читает остатки и цены по OData; периодическая сверка закрывает пропуски.
   - Остатки уходят в магазин подписанными вебхуками.
3. **Отгрузка** (2.1). Отгруженный заказ → «Реализация товаров» на основании заказа. Контроль остатков — в транзакции 1С; при нехватке товара 1С отвечает 422, и повтора нет.
4. **Склады** (3.0). Остатки по складам, склад отгрузки в заказе.
5. **Поступления** (4.0).
   - Документ поставщика → OCR и правила → проверки → утверждение человеком.
   - Утверждённый документ → Hub `POST /receipts` (outbox) → 1С: непроведённое «Поступление товаров». Проводит бухгалтер; проведённый документ Hub не перезаписывает.
6. **Ассистент.**
   - Claude Code → MCP по HTTP, Bearer — токен Hub самого пользователя → ассистент → Hub и docproc с этим же токеном.
   - Изменения — только как предложения. Решение принимает оператор в админке.

### Решения и почему
- **Порт и адаптер.**
  - Политика синхронизации зависит только от `AccountingGateway`: когда синхронизировать, повторы, статусы, журнал, ручной повтор.
  - Всё про 1С — в адаптере; цель (1С или тестовый двойник) задаётся настройкой.
  - Тестовый двойник подстраивается под поведение настоящей 1С, а не наоборот.
- **Синхронизация по состоянию, а не по событиям.** В 1С уходит текущее состояние заказа. Устаревшее изменение не перезапишет свежее, а повтор безопасен.
- **Повторы и отказы различаются.** Сеть, таймаут или 5xx — до 8 попыток с растущей паузой (2 с → 6 с → 18 с … до 10 мин). Отказ 1С (4xx, проверка заполнения) сразу уходит в «Проблемы» с текстом 1С: повтор тех же данных не поможет.
- **HTTP-сервис вместо записи через OData.** На 1С 8.5.1 OData `PATCH` возвращает 405, `PUT` обнуляет ссылки и снимает проведение, а программная запись через OData пропускает проверку заполнения. Найдено при приёмке на настоящей платформе. Контракт обновлён, двойник повторяет это поведение.
- **Человек в контуре — на уровне данных, а не только интерфейса.**
  - Ограничение в базе: у утверждённого документа есть проверяющий.
  - Запросы ассистента помечены каналом, и docproc отказывает этому каналу в любом решении.
  - У модели нет инструмента «подтвердить».
- **Права ассистента = права человека.** Каждый вызов идёт в Hub с токеном пользователя. Изменение выполняется с токеном подтвердившего, поэтому в журнале Hub виден он.

### Приёмка на настоящей 1С
Учебная среда: настоящая платформа 1С:Предприятие 8.5, учебная база с вымышленными данными. Это не коммерческое внедрение.

| Контракт | Что проверено | Итог |
|---|---|---|
| 1.1 | Создание, изменение и проведение заказа, пометка удаления, отказ при неизвестном артикуле | 4 сценария |
| 2.x | Остатки, цены, отгрузка с контролем остатков | 8 из 8 |
| 3.0 | Несколько складов, перенос старых документов без изменения итогов | 17 из 17 |
| 4.0 | Непроведённое поступление, повтор без дубля, проведённый документ не перезаписывается | 20 из 20 |

После каждой приёмки остатки возвращались к исходным, документы не удалялись.

## English

### Components

| Component | Technology | Role |
|---|---|---|
| **Integration Hub** | TypeScript, NestJS, Drizzle ORM, PostgreSQL | The integration point: shop webhooks, orders, 1C sync, catalog and stock, shipments, warehouses, CSV/Excel, operation log, operator roles |
| **Admin panel** | Nuxt 4 (server proxy, token in an httpOnly cookie) | Operator screens: orders, stock, problems with retry, webhooks, log, incoming documents, decisions on assistant proposals |
| **1C:Enterprise 8.5** | BSL, HTTP service, OData, registers, scheduled job | The accounting system. Training configuration: catalogs, sales order, sale, goods receipt, stock and price registers, a notification queue to the Hub |
| **AI Document Processor** | Python, FastAPI, SQLAlchemy, pdfplumber, Tesseract | Takes PDFs, scans and photos; OCR, rule-based fields, checks; sends approved documents to the Hub |
| **AI Business Assistant** | Python, FastAPI, MCP Python SDK | MCP server for Claude Code: reads Hub data and documents, proposes changes, journal, knowledge base |
| **n8n** | n8n | Operator alerts (Telegram, email) and a daily digest |

One modular monolith per service, one PostgreSQL with separate databases, Docker Compose, CI in GitHub Actions per service.

### Data flows
1. **Shop order → 1C** (contract 1.1).
   - A signed webhook (Standard Webhooks, HMAC, replay protection) → schema and totals validation.
   - The order and its sync task are written in one transaction (transactional outbox).
   - The adapter resolves products by SKU and the counterparty by email, phone or name, then calls `PUT /hs/hub/orders/{id}`: 1C writes and posts the document.
   - A cancelled order is marked for deletion.
2. **Stock and prices 1C → Hub → shop** (contract 2.x).
   - 1C register movements enqueue an event in the same 1C transaction, and a scheduled job pushes it to the Hub.
   - The Hub reads stock and prices over OData; periodic reconciliation fills gaps.
   - Stock goes to the shop as signed webhooks.
3. **Shipment** (2.1). A shipped order becomes a sale document based on the order. Stock control runs inside the 1C transaction; if stock is short, 1C answers 422 and the Hub does not retry.
4. **Warehouses** (3.0). Stock per warehouse; the order carries its shipping warehouse.
5. **Supplier receipts** (4.0).
   - A supplier document → OCR and rules → checks → human approval.
   - The approved document → Hub `POST /receipts` (outbox) → an unposted goods receipt in 1C. The accountant posts it, and the Hub never overwrites a posted document.
6. **Assistant.**
   - Claude Code → MCP over HTTP with the user's own Hub token as Bearer → assistant → Hub and docproc with that same token.
   - Changes are proposals only; an operator decides in the admin panel.

### Decisions and why
- **Port and adapter.**
  - The sync policy depends only on `AccountingGateway`: when to sync, retries, statuses, log, manual retry.
  - Everything 1C-specific lives in the adapter, and the target (1C or the test double) is configuration.
  - The double follows the real platform's behaviour, never the other way round.
- **State-based sync.** 1C receives the order's current state, so a stale change cannot overwrite a fresh one and repeats are safe.
- **Outages and rejections are different.** Network errors, timeouts and 5xx get up to 8 attempts with growing delays (2 s → 6 s → 18 s … up to 10 min). A 1C rejection (4xx, validation) goes straight to "Problems" with 1C's message, because repeating the same data will not help.
- **An HTTP service instead of OData writes.** On 1C 8.5.1, OData `PATCH` returns 405, `PUT` clears references and unposts the document, and OData writes skip validation. This was found during acceptance on the real platform. The contract was updated, and the double reproduces this behaviour.
- **Human in the loop at the data level, not just in the UI.**
  - A database constraint: an approved document has a reviewer.
  - Assistant requests carry a channel tag, and docproc refuses that channel on every decision.
  - The model has no "confirm" tool.
- **Assistant rights = the person's rights.** Every call reaches the Hub with the user's token. A change runs with the confirmer's token, so the Hub's own log shows who confirmed it.

### Acceptance on real 1C
A training environment: the real 1C:Enterprise 8.5 platform with a training database and fictional data. This is not a commercial deployment.

| Contract | What was checked | Result |
|---|---|---|
| 1.1 | Create, update and post an order; mark for deletion; reject an unknown SKU | 4 scenarios |
| 2.x | Stock, prices, shipment with stock control | 8 / 8 |
| 3.0 | Multiple warehouses; old documents moved without changing totals | 17 / 17 |
| 4.0 | Unposted receipt, repeat without a duplicate, a posted document is not overwritten | 20 / 20 |

After each acceptance run, stock returned to its starting values and no documents were deleted.
