# Кейс 1. Интеграция интернет-магазина с 1С:Предприятие через Integration Hub

> Личный учебно-демонстрационный проект, не коммерческий: компания, товары и заказы вымышлены. 1С — **настоящая платформа 1С:Предприятие 8.5.1.1522**, учебная база с конфигурацией, подготовленной для проекта. **Тестирование проводилось на учебной среде 1С, а не в коммерческом внедрении.**

## Бизнес-проблема
Небольшая торговая компания продаёт через интернет-магазин и ведёт учёт в 1С. Заказы переносят руками, поэтому:
- в 1С появляются опечатки и дубли;
- остатки на сайте расходятся со складом;
- если что-то не дошло до 1С, об этом узнают от покупателя.

## Решение
Integration Hub — сервис между магазином и 1С:
- **Заказы магазина → 1С.** Входящие вебхуки с подписью (Standard Webhooks) принимаются ровно один раз и проверяются. Затем через очередь с повторами (transactional outbox) создаётся «Заказ покупателя»; контрагент ищется по почте, телефону или имени.
- **Справочники, цены и остатки 1С → Hub → магазин.** 1С сама сообщает об изменениях, Hub читает данные по OData, а периодическая сверка закрывает пропуски. Остатки уходят в магазин подписанными вебхуками.
- **Отгрузка.** Отгруженный заказ превращается в «Реализацию товаров» в 1С; контроль остатков — в транзакции 1С.
- **Несколько складов** (контракт 3.0), **импорт и экспорт CSV/Excel**.
- **Ошибки не теряются.** Сбой связи — повтор с растущими паузами; отказ 1С (например, неизвестный артикул) — сразу в «Проблемы» с текстом ошибки и кнопкой повтора.
- **Уведомления через n8n:** Telegram, email, ежедневная сводка.
- **Админ-панель для операторов** (Nuxt 4): заказы, остатки по складам, проблемы, вебхуки, журнал операций, роли.

## Архитектура
```
Магазин ──вебхуки──► Integration Hub (NestJS, PostgreSQL, outbox) ──OData + HTTP-сервис──► 1С:Предприятие 8.5
   ▲                     │   ▲                                                              │
   └──остатки (вебхуки)──┘   └──────────── уведомления об изменениях ◄──────────────────────┘
                         ├──► n8n → Telegram / email
                         └──► Админ-панель (Nuxt 4, сервер-прослойка, токен в httpOnly-cookie)
```
- **Контракт интеграции первичен.** Его реализуют три стороны: конфигурация 1С, адаптер Hub и MOCK 1С для разработки.
- Бизнес-логика зависит только от порта `AccountingGateway`. Переключение с MOCK на настоящую 1С — только настройкой.
- Модульный монолит, Docker Compose, CI в GitHub Actions на каждый PR, проверка секретов (gitleaks).

## Результат
- **Проверено на настоящей 1С** (приёмочные тесты Hub против работающей платформы):
  - контракт 1.1 — 4 сценария (21.11.2026);
  - контракт 2.x — 8 из 8;
  - склады (3.0) — 17 из 17;
  - поступления (4.0) — 20 из 20 (25.11.2026).
- В том числе проверено: создание и проведение документов, пометка удаления при отмене, отказ без повтора при неизвестном артикуле. После каждой приёмки остатки возвращались к исходным, документы не удалялись.
- **Автотесты Hub:** 138 unit, 96 e2e на PostgreSQL, 40 тестов тестовых двойников, 25 UI-тестов против работающего Hub, 5 приёмочных тестов n8n (на тестовом стенде Telegram и почты).
- Скриншоты: [заказы в 1С, созданные Hub](../screenshots/onec-orders-from-hub.png), [номенклатура в 1С](../screenshots/onec-products-demo.png) — **настоящая 1С**. Админ-панель: [отгруженный заказ](../screenshots/admin-order-shipped.png), [остатки](../screenshots/admin-products.png), уведомления n8n: [процесс](../screenshots/n8n-alerts-workflow.png), [письмо](../screenshots/n8n-alert-email-mailpit.png) — **Hub на стенде с MOCK 1С**.

## Как организована AI-разработка
- Я формулировал бизнес-требования, принимал архитектурные решения и проверял результат. Код, тесты, Docker, CI и документацию писал Claude Code (агент) по письменным правилам проекта ([как организована работа](../docs/ai-assisted-delivery.md)):
  - ветка и PR на каждую задачу, зелёный CI перед слиянием;
  - «готово» — только после проверки командой;
  - MOCK никогда не выдаётся за интеграцию.
- Окружение 1С (сервер 1С в Docker) настроено и задокументировано; перед каждым изменением учебной базы снимается и проверяется резервная копия.

**Стек:** TypeScript, NestJS, Drizzle ORM, PostgreSQL, Nuxt 4, n8n, 1С:Предприятие 8.5 (BSL, OData, HTTP-сервисы, регистры), Docker, GitHub Actions.

---

# Case 1. Online shop ↔ 1C:Enterprise integration through an Integration Hub

> A personal learning/demo project, not a commercial one, with a fictional company and data. The accounting side is the **real 1C:Enterprise 8.5.1.1522 platform**: a training database with a configuration built for the project. **Testing used a training 1C environment, not a commercial deployment.**

**Problem.** Orders are retyped from the shop into 1C. This causes typos and duplicates, and stock on the site drifts away from the warehouse. Failures surface only when a customer complains.

**Solution.**
- Signed shop webhooks are taken in exactly once and validated.
- A transactional outbox with retries creates sales orders in 1C.
- Catalog, prices and stock come from 1C: 1C notifies the Hub, the Hub reads over OData, and periodic reconciliation fills any gaps.
- Shipments become sales documents in 1C. The Hub supports several warehouses and CSV/Excel import/export.
- Errors are visible with a retry button. Alerts go through n8n (Telegram, email, daily digest).
- An operator admin panel with roles (Nuxt 4).

**Architecture.**
- The integration contract comes first: the 1C configuration, the Hub adapter and a 1C test double all implement it.
- Business logic depends on an `AccountingGateway` port, so switching from the double to real 1C is configuration only.
- Modular monolith, Docker Compose, CI on every PR.

**Results.**
- Acceptance tests against the **real 1C platform**: contract 1.1 (4 scenarios), 2.x (8/8), warehouses (17/17), supplier receipts (20/20).
- Hub test suite: 138 unit, 96 e2e, 40 test-double tests, 25 UI and 5 n8n acceptance tests.

**AI-assisted delivery.**
- I set the business requirements, made the architecture decisions and accepted the results.
- Claude Code (an AI agent) wrote the code, tests, infrastructure and docs under written project rules:
  - a PR and green CI for every change;
  - "done" means verified by a command;
  - a test double is never presented as the integration.
