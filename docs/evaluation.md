# Оценка AI-подсказок по документам / Evaluating AI suggestions on documents

[Русский](#русский) · [English](#english)

## Русский

> **Это синтетический набор:** 5 уникальных вымышленных документов в 4 форматах — 20 файлов, 456 полей эталона. Цифры показывают поведение на этом наборе и **не являются точностью на реальных документах**.

### Вопрос
Насколько хорошо модель в Claude Code через MCP находит и исправляет ошибки распознавания? И не «подгоняет» ли она верные поля, когда ошибка в самом документе поставщика?

### Набор
- 5 вымышленных документов × 4 формата: текстовый PDF, скан PNG, скан PDF, фото JPG.
- Эталон — то, что напечатано в документе.
- В двух документах намеренная ошибка самого поставщика:
  - итог не равен сумме строк;
  - неверная контрольная цифра БИН.

  «Исправить» верно распознанное поле в таких документах — ошибка. Правильная реакция — замечание.

### Как проводился прогон
- **Изоляция.** Отдельные копии сервисов, своя база на каждый формат и на каждый прогон. Рабочие данные не затрагиваются.
- **Нейтральные имена файлов** (`doc-01.pdf` …): в исходных именах были подсказки.
- **Сначала правила, потом модель.** Поля распознают правила, затем на каждый документ — один запуск Claude Code с одинаковой инструкцией:
  - подключён только MCP-сервер ассистента;
  - чтение файлов, shell и веб запрещены, поэтому эталон модели недоступен.
- **Ничего не меняется.** Ничего не утверждалось, не отправлялось в 1С и не удалялось. Документы после прогона не изменились.
- **Подсчёт.** Каждое поле попадает ровно в одну категорию: верно и не тронуто / исправлено верно / исправлено неверно / ошибка пропущена / испорчено / выдумано. Подсчёт покрыт тестами. Названа ли ошибка поставщика в комментарии, проверено по ключевым словам и вручную.

### Результаты: 3 независимых прогона

| Показатель | Прогон 1 | Прогон 2 | Прогон 3 |
|---|---|---|---|
| Ошибок распознавания у правил (все на сканах и фото) | 10 | 10 | 10 |
| **Исправлено подсказкой верно** | 8 | 8 | 9 |
| Исправлено неверно | 0 | 0 | 0 |
| **Испорчено верных полей** (из 446) | 0 | 0 | 0 |
| Выдумано полей | 0 | 0 | 0 |
| **Ошибка поставщика отмечена замечанием** (из 8) | 8 | 8 | 8 |
| Поля подогнаны под проверку | 0 | 0 | 0 |

- Медиана — 21 с на документ.
- Неисправленные ошибки модель каждый раз называла в комментарии для проверяющего.

### Ограничения
- Один запуск на документ на прогон; модель недетерминирована.
- 5 уникальных документов — выборка маленькая.
- Настоящие документы поставщиков разнообразнее.
- Набор трудных документов подготовлен (искажённые фото, поворот, обрезка, счета на казахском), но ещё не оценивался.

## English

> **This is a synthetic set:** 5 unique fictional documents in 4 formats — 20 files, 456 reference fields. The figures describe behaviour on this set and are **not accuracy on real documents**.

### Question
How well does the model in Claude Code, working over MCP, find and fix recognition errors? And does it "bend" correct fields when the error is in the supplier's document itself?

### Set
- 5 fictional documents × 4 formats: text PDF, PNG scan, PDF scan, JPG photo.
- The reference is what is printed on the document.
- Two documents contain a deliberate supplier-side error:
  - the total does not match the sum of the lines;
  - the tax ID has a wrong check digit.

  "Fixing" a correctly read field there is a mistake; the right response is a note.

### How the runs worked
- **Isolation.** Separate service copies, with a database per format and per run. Working data is untouched.
- **Neutral file names** (`doc-01.pdf` …): the original names contained hints.
- **Rules first, then the model.** Rules extract the fields, then Claude Code runs once per document with the same instruction:
  - only the assistant's MCP server is connected;
  - file access, shell and web are blocked, so the reference is out of the model's reach.
- **Nothing changes.** Nothing was approved, sent to 1C or deleted. The documents were unchanged after every run.
- **Scoring.** Every field lands in exactly one category: kept / fixed / wrong fix / missed / broken / invented. The scorer has tests. Whether a note names the supplier-side error was checked by keywords and by hand.

### Results: 3 independent runs

| Measure | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| Recognition errors left by the rules (all on scans and photos) | 10 | 10 | 10 |
| **Fixed correctly by the suggestion** | 8 | 8 | 9 |
| Wrong fixes | 0 | 0 | 0 |
| **Correct fields broken** (of 446) | 0 | 0 | 0 |
| Invented fields | 0 | 0 | 0 |
| **Supplier-side error noted** (of 8) | 8 | 8 | 8 |
| Fields bent to pass a check | 0 | 0 | 0 |

- Median: 21 s per document.
- Every error the model did not fix, it named in a comment for the reviewer.

### Limitations
- One run per document per pass; the model is not deterministic.
- 5 unique documents is a small sample.
- Real supplier documents vary more.
- A hard set (distorted photos, rotation, cropping, Kazakh-language invoices) is prepared but not yet evaluated.
