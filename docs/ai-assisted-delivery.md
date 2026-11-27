# Как организована разработка с AI-агентом / AI-assisted delivery

[Русский](#русский) · [English](#english)

## Русский

### Роли

| Я | AI-агент (Claude Code) |
|---|---|
| Бизнес-задача и требования, ограничения (например, «бюджет на API — 0», «в 1С — только после проверки человеком») | Проектирование в рамках требований, код, тесты, Docker, CI, документация |
| Архитектурные решения на границах: контракт интеграции, что автоматизируется, а что решает человек | Git: ветка, коммиты, PR, ожидание CI, слияние |
| Приёмка результата, в том числе на настоящей 1С | Отчёт: что сделано, как проверено, что **не** проверено |
| Действия, которые агенту запрещены: доступы, ключи, платные ресурсы, публикация | Остановка и запрос, если без человека нельзя |

### Письменные правила проекта (выдержка)
- **«Готово» = запущено и проверено командой.** Непроверенный код помечается как непроверенный. Нельзя сообщать об успехе теста, CI или деплоя, не проверив результат.
- **Не выдумывать** версии, возможности API, результаты тестов. Нет данных — так и писать.
- **Моки помечаются явно.** У каждого результата указано, против чего он проверен: настоящая 1С или тестовый двойник.
- **Контракт первичен.** Любое изменение интеграции начинается с контракта.
- **Процесс:** ветка на задачу → lint, typecheck, тесты, сборка → PR с описанием «что сделано / как проверено / что не проверено» → зелёный CI → squash merge. Conventional Commits.
- **Безопасность:** секреты только в `.env` (в Git — `.env.example`); gitleaks в pre-commit и в CI; данные только вымышленные.
- **Опасные действия** — удаление данных, force push, платные ресурсы, публикация — только с отдельного согласия.

### В цифрах
- 38 PR, каждый с зелёным CI. Первый — 20.11.2026, последний — 25.11.2026.
- 6 workflow в GitHub Actions: по одному на сервис плюс проверка секретов.
- Проверка секретов по всей истории — утечек нет.

### Где проверка нашла то, чего не было в плане
- **Настоящая 1С ведёт себя не так, как документация OData.** `PATCH` → 405, `PUT` снимает проведение. Контракт перевели на HTTP-сервис, тестовый двойник повторяет поведение платформы.
- **Настоящий Claude Code нашёл пробел в дизайне.** Оставить замечание без правки полей было нельзя. Добавили «замечание» как отдельный тип подсказки.
- **Оценщик качества ошибся.** Пустую строку он считал выдуманным значением. Оценщик исправили, добавили тест и пересчитали все прогоны.

## English

### Roles

| Me | AI agent (Claude Code) |
|---|---|
| Business problem, requirements and constraints (e.g. "zero API budget", "nothing reaches 1C without human review") | Design within the requirements, code, tests, Docker, CI, docs |
| Architecture decisions at the boundaries: the integration contract, what is automated and what a person decides | Git: branch, commits, PR, waiting for CI, merge |
| Acceptance, including on real 1C | A report: what was done, how it was checked, what was **not** checked |
| Actions the agent may not take: access, keys, paid resources, publishing | Stops and asks when a human is required |

### Written project rules (excerpt)
- **"Done" means run and verified by a command.** Unverified code is marked as such. A test, CI run or deploy is never reported as passing without checking.
- **No inventing** versions, API capabilities or test results. Missing data is stated as missing.
- **Mocks are labelled.** Every result says what it was verified against: real 1C or a test double.
- **The contract comes first.** Every integration change starts with the contract.
- **Process:** a branch per task → lint, typecheck, tests, build → a PR stating what was done, how it was checked and what was not → green CI → squash merge. Conventional Commits.
- **Security:** secrets only in `.env` (Git holds `.env.example`); gitleaks in a pre-commit hook and in CI; fictional data only.
- **Risky actions** (deleting data, force push, paid resources, publishing) need explicit consent.

### In numbers
- 38 pull requests, each with green CI. The first was on 2026-11-20 and the last on 2026-11-25.
- 6 GitHub Actions workflows: one per service plus a secret scan.
- A secret scan of the full history found no leaks.

### Where verification found what the plan missed
- **Real 1C does not behave like the OData docs suggest.** `PATCH` returns 405 and `PUT` unposts the document. The contract moved to an HTTP service, and the test double now reproduces the platform's behaviour.
- **Real Claude Code exposed a design gap.** It could not leave a note without editing fields, so a "note" became a separate suggestion type.
- **The quality scorer was wrong.** It counted an empty string as an invented value. The scorer was fixed, a test was added and every run was re-scored.
