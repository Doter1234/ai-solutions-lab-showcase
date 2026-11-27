# Кейс 3. AI-ассистент для операторов: данные Hub и 1С, изменения — только с подтверждением человека

> Личный учебно-демонстрационный проект, не коммерческий: компания, регламенты и данные вымышлены. Платный API не используется: роль чата выполняет Claude Code с обычной подпиской, данные и действия даёт MCP-сервер проекта.

## Бизнес-проблема
Операторы и менеджеры тратят время на вопросы вроде «что на складе?», «почему заказ не ушёл в 1С?», «что сломалось за ночь?», «как оформить возврат?». Хочется спросить ассистента, но страшно дать модели право что-то менять в учётных данных.

## Решение
- **MCP-сервер поверх Integration Hub и AI Document Processor, 17 инструментов:**
  - товары и остатки по складам, заказы, поступления, отчёт за день, «что требует внимания»;
  - поиск по базе знаний — регламентам компании.
- **Права — роли Hub.** Каждый вызов идёт в Hub с токеном самого пользователя, поэтому ассистент не видит и не делает больше, чем человек.
- **Изменения — только с подтверждением человеком.** Ассистент лишь *предлагает*: повторить выгрузку заказа или поступления в 1С, создать заявку на закупку. Предложение — черновик с описанием простыми словами. Решение принимает оператор на экране «Ассистент» в админке Hub:
  - изменение выполняется с правами подтвердившего и ровно один раз (два одновременных подтверждения дают «выполнено» и «уже решено»);
  - неподтверждённое предложение истекает через 30 минут;
  - у модели нет инструмента «подтвердить».
- **Журнал:** кто, какой инструмент, с какими параметрами, результат, кто принял решение.
- **Подсказки по входящим документам** (проект 02): ассистент читает документ на проверке и оставляет подсказку по полям или замечание. Применить, утвердить или отправить документ он не может: таких инструментов нет, а docproc отказывает каналу ассистента в любом решении.
- **База знаний:** вымышленные регламенты (приёмка, возвраты, заказы и 1С, закупки, инвентаризация, НДС). Поиск — полнотекстовый в PostgreSQL с русской морфологией, каждый ответ со ссылкой на раздел-источник.

## Архитектура
```
Claude Code (подписка, без API-ключа) ──MCP по HTTP, Bearer = токен Hub──► ассистент (FastAPI + MCP SDK)
                                                                              │ с токеном пользователя
Админка Hub: «Ассистент» — подтвердить / отклонить ──────────────────────────►├──► Integration Hub ──► 1С
                                                                              └──► PostgreSQL: действия, журнал, база знаний
```
- Официальный MCP SDK 2.3, транспорт Streamable HTTP без сессий; защита от DNS rebinding.
- Инструменты отделены от модели. Если появится бюджет, собственный чат на API подключится к тем же инструментам и тем же правилам подтверждения.

## Результат
- **Проверено с настоящим Claude Code** (25.11.2026, вход по подписке, без API-ключа). Claude Code сам выбрал инструменты и ответил по живым данным стенда со ссылкой на регламент. Заявку на закупку он оставил черновиком до решения человека. Он же заметил неточность в описании заявки (сумма остатков по всем складам вместо одного), и её исправили.
- Ассистент работает из Docker Compose: 113 МБ памяти.
- **Качество подсказок по документам измерено** на синтетическом наборе: 5 вымышленных документов × 4 формата, 3 прогона.
  - Из 10 ошибок распознавания 8–9 исправлены верно, остальные названы в комментарии.
  - 0 неверных правок; 0 из 446 верных полей испорчено.
  - Ошибки самого документа поставщика отмечены 8 из 8 в каждом прогоне, подгонки полей под проверку — 0.
  - Это поведение на учебном наборе, не точность на реальных документах.

  Подробно — кейс 2.
- **50 автотестов ассистента:** настоящий HTTP-сервер и MCP-клиент; роли; одновременное подтверждение; истечение срока; отказ Hub; 12 контрольных вопросов к базе знаний.
- **4 UI-теста:** экран решений в админке и подсказки на экране проверки документа.
- Данные Hub на стенде получены **с MOCK 1С**. Связка Hub ↔ настоящая 1С подтверждена отдельно приёмочными тестами (кейс 1).
- Скриншоты: [предложения на подтверждение](../screenshots/assistant-pending.png), [журнал](../screenshots/assistant-journal.png).

## Как организована AI-разработка
- Главное требование задал я: «изменения — только после подтверждения человеком, с разграничением прав и журналом». Ещё одно ограничение — нулевой бюджет на API. Поэтому чатом служит Claude Code через MCP, а не собственная интеграция с платным API.
- Claude Code спроектировал и реализовал сервис, тесты и экран. API нового MCP SDK 2.x он сверил по исходникам пакета, а не по памяти. Ранжирование поиска подобрано замерами на контрольных вопросах.

**Стек:** Python 3.12, FastAPI, MCP Python SDK 2.3, SQLAlchemy (async), PostgreSQL (полнотекстовый поиск), Nuxt 4, NestJS (Hub), Docker Compose, GitHub Actions.

---

# Case 3. An AI assistant for operators: Hub and 1C data, changes only with human approval

> Demo project with a fictional company and data. No paid API: Claude Code on a regular subscription is the chat, and the project's MCP server provides the data and actions.

**Problem.** Staff spend time on questions like "what's in stock?", "why didn't this order reach 1C?", "how do we handle returns?". Letting a model change accounting data is risky.

**Solution.**
- An MCP server over the Integration Hub and the Document Processor with 17 tools: stock, orders, receipts, daily report, attention overview, a sourced knowledge-base search and document-review suggestions.
- Every call uses the user's own Hub token.
- Write actions are only *proposed*. An operator confirms or rejects them in the admin panel. The change runs once, with the confirmer's rights, and is journaled. The model has no "confirm" tool.

**Results.**
- Verified end to end with **real Claude Code** (subscription login, no API key) and in Docker Compose (113 MiB).
- Document suggestions were measured on a synthetic set (5 fictional documents × 4 formats, 3 runs): 8–9 of 10 recognition errors fixed, the rest flagged, 0 wrong edits, 0 of 446 correct fields changed. Supplier-side errors were noted 8/8 times in every run. This is behaviour on a training set, not accuracy on real documents.
- 50 automated tests and 4 UI tests.
- Hub data on the demo stack comes from a 1C test double; the Hub ↔ real 1C link is proven separately (case 1).

**AI-assisted delivery.**
- I set the human-in-the-loop requirement and the zero-budget constraint.
- Claude Code built and tested the service. It checked the new MCP SDK 2.x against the package sources and tuned search on measured control questions.
