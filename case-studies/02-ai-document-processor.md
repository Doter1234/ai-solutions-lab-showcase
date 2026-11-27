# Кейс 2. Входящие счета и накладные → проверка человеком → 1С (AI Document Processor)

> Личный учебно-демонстрационный проект, не коммерческий: все документы и организации вымышлены, на каждом документе есть пометка «ДЕМО». 1С — учебная среда на настоящей платформе, а не коммерческое внедрение. Платные AI-сервисы не используются.

## Бизнес-проблема
Бухгалтерия вручную вбивает в 1С входящие счета и накладные поставщиков: PDF, сканы, фото с телефона. Это долго, и появляются ошибки:
- опечатки в суммах и артикулах;
- неверный БИН;
- один документ заводят дважды.

## Решение
- **Приём файлов и очередь обработки:** PDF, сканы, фото.
- **Текст документа.** У PDF берётся текстовый слой, у сканов и фото работает OCR (Tesseract: русский, казахский, английский) с выравниванием наклона.
- **Поля по правилам:** номер, дата, поставщик, покупатель, БИН, строки, суммы, НДС. Артикулы сверяются с каталогом 1С с поправкой на похожие латинские и кириллические буквы (`СУР-СЕR-350` = `CUP-CER-350`).
- **Проверки:**
  - контрольная цифра БИН/ИИН;
  - сумма строк = итог;
  - НДС 16 % (Казахстан с 2026 г.);
  - дубликаты.
- **Экран проверки в админке Hub.** Оригинал показан рядом с полями, ошибки — у своих полей. Документ можно исправить, утвердить (только без ошибок) или отклонить с причиной.
- **Только после утверждения человеком** документ уходит через Hub в 1С и становится непроведённым «Поступлением товаров»; проводит его бухгалтер.
- **Подсказки AI без платного API.** Claude Code (подписка, через MCP) читает документ на проверке и оставляет подсказку по полям или замечание. Документ не меняется: подсказку применяет человек, утверждает тоже человек. Отдельный канал ассистента технически не может принять решение по документу.

## Архитектура
```
Файл → docproc (FastAPI, очередь) → текст (pdfplumber / Tesseract) → поля (правила) → проверки
     → экран проверки (админка Hub, вход и роли — Hub) → утверждение человеком
     → Hub POST /receipts (outbox, повторы) → 1С HTTP-сервис → «Поступление товаров» (не проведено)
```
- Извлечение полей — за портом `FieldExtractor`. LLM подключается без переделки остального: это этап 4, отложен до появления бюджета.
- Права и журнал общие с Hub. Каждое утверждение и отправка записываются на конкретного оператора.

## Результат
- **Передача в 1С проверена на настоящей 1С** 8.5.1.1522, учебная среда (25.11.2026). Приёмка контракта 4.0 — 20 из 20 сценариев:
  - документ создаётся непроведённым;
  - повторная отправка не создаёт дубль;
  - проведённый документ не перезаписывается.

  После приёмки остатки равны исходным, резервные копии базы сняты до и после.
- **Качество на 15 вымышленных сканах и фото:**
  - распознано полей после правил и каталога — 332 из 342 (97 %);
  - артикулов — 21 из 21;
  - на текстовых PDF — 114 из 114.
- **Подсказки Claude Code — синтетический набор:** 5 вымышленных документов × 4 формата = 20 файлов, 456 полей; изолированная копия; **3 независимых прогона**. Это поведение на учебном наборе, а не точность на реальных документах.
  - Из 10 ошибок распознавания (все на сканах и фото) **8–9 исправлены верно**, остальные названы в комментарии для проверки человеком.
  - **0 неверных исправлений и 0 испорченных верных полей** во всех трёх прогонах.
  - В двух документах с ошибкой самого поставщика (неверный итог, неверный БИН) модель **8 из 8 раз в каждом прогоне** оставила замечание и ни разу не подогнала поля под проверку.

  Методика и сырые данные: [docs/evaluation.md](../docs/evaluation.md).
- 80 автотестов, в том числе OCR; в CI OCR-тесты пропускать запрещено.
- Скриншоты: [входящие документы](../screenshots/docproc-documents.png), [утверждённый документ, переданный в 1С](../screenshots/docproc-document-approved.png). Это **стенд с MOCK 1С**: номер документа 1С на экране выдан тестовым двойником. Скриншот поступления в самой 1С будет снят при следующем запуске платформы.

## Как организована AI-разработка
- Я поставил задачу и ограничение «без платных сервисов» и принимал решения на границе «автоматика / человек». Например: в 1С уходит только утверждённый человеком документ, и проводит его бухгалтер.
- Реализацию, тесты, замеры качества OCR и документацию выполнял Claude Code. Каждая цифра качества получена замером, а не оценкой.

**Стек:** Python 3.12, FastAPI, SQLAlchemy, Alembic, PostgreSQL, pdfplumber, Tesseract OCR, Nuxt 4 (экран проверки), NestJS (Hub), 1С:Предприятие 8.5, Docker, GitHub Actions.

---

# Case 2. Supplier invoices → human review → 1C (AI Document Processor)

> Demo project with fictional documents marked "DEMO". 1C is a training environment on the real platform, not a commercial deployment. No paid AI services are used.

**Problem.** Accountants retype supplier invoices and waybills (PDFs, scans, phone photos) into 1C. This is slow and leads to typos, wrong tax IDs and duplicates.

**Solution.**
- Upload and a processing queue. Text comes from the PDF text layer or from OCR (Tesseract: Russian, Kazakh, English) with deskew.
- Fields are extracted by rules. Articles are matched to the 1C catalog despite Latin/Cyrillic look-alikes.
- Checks: BIN checksum, totals, 16 % VAT, duplicates.
- A review screen shows the original next to the fields.
- **Only a document a person has approved** goes through the Hub to 1C, as an unposted goods receipt.

**Results.**
- Transfer to 1C was accepted on the **real 1C platform** (20/20 scenarios).
- Field accuracy on 15 fictional scans and photos is 97 % (332/342); 21/21 articles were matched.
- **AI suggestions with no paid API:** Claude Code (subscription, over MCP) reviews a document and leaves field suggestions or a note. A person applies them and approves.
- Measured on a **synthetic** set (5 fictional documents × 4 formats = 20 files, 456 fields), isolated copy, **3 independent runs** — behaviour on a training set, not accuracy on real documents:
  - of 10 recognition errors, **8–9 were fixed correctly** and the rest were flagged for the reviewer;
  - **0 wrong edits and 0 correct fields changed** in all runs;
  - on documents whose own data is wrong (total, tax ID), the model left a note **8/8 times in every run** and never bent fields to pass a check.
- 80 automated tests, OCR included.

**AI-assisted delivery.**
- I set the goal and the "no paid services" constraint, and drew the line between automation and human decisions.
- Claude Code implemented, tested and measured everything. Every quality figure comes from a measurement.
