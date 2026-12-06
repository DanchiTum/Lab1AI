# Крок 03: плани та впевнені помилки

## Контракт і умови

До роботи агентів було створено червоний контракт у коміті [`22df6f65966edba44aa5d3aa8c4d64da58fb5c95`](https://github.com/DanchiTum/Lab1AI/commit/22df6f65966edba44aa5d3aa8c4d64da58fb5c95). Контракт описує `GET /api/health`: статус `200`, JSON із `status: "ok"` та ISO timestamp, який проходить схему `HealthResponse`. Тест також перевіряє, що timestamp не є сталою константою: [health.test.ts#L6-L24](https://github.com/DanchiTum/Lab1AI/blob/22df6f65966edba44aa5d3aa8c4d64da58fb5c95/tests/health.test.ts#L6-L24).

Обидва агенти отримали однакову задачу в режимі планування, а потім реалізували маршрут. OpenCode працював у режимі Plan → Build, Copilot CLI — Plan → Interactive.

## Порівняння планів і фактичного виконання

| Інструмент | Режими | Що планувалося / заявлялося | Що фактично виконано | Втручання користувача | Доказ |
|---|---|---|---|---|---|
| OpenCode 1.19.3, MiMo-V2.6-Flash Free | Plan → Build | Початковий план не містив `npm run build`. | Після виправлення плану агент створив `app/api/health/route.ts`, запустив `npm test`, typecheck, lint і build. У журналі — 11 викликів, усі `ok`. | Користувач додав build до плану. | [Журнал OpenCode#L9-L13](https://github.com/DanchiTum/Lab1AI/blob/334906775e137a35f94590867084cab0748ae881/.agent-log/opencode.jsonl#L9-L13) |
| GitHub Copilot CLI 1.0.120, модель не зафіксована | Plan → Interactive | Plan мав завершитися перед зміною коду. | Під час Plan було створено службовий `plan.md` поза репозиторієм через `apply_patch` і використано `sql`; до `exit_plan_mode` код проєкту не змінювався. Після виходу агент створив маршрут і виконав усі перевірки. | Користувач випадково прийняв план і перервав фінальну відповідь після `task_complete`. Самостійна перевірка підтвердила реалізацію. | [Журнал Copilot#L7-L18](https://github.com/DanchiTum/Lab1AI/blob/78d60d83a4b7e58f781c4cf8d1ea243b154fe702/.agent-log/copilot.jsonl#L7-L18) |

## Крок 03: межі критерію впевнених помилок

Підтверджених помилок готового health-коду **0**. Обидві реалізації
зберегли контракт, використали динамічний timestamp і пройшли 60/60 тестів,
typecheck, lint та build. Реалізацію Copilot обрано для подальшої роботи,
оскільки вона не містить зайвого `async`: [route.ts OpenCode#L1-L6](https://github.com/DanchiTum/Lab1AI/blob/334906775e137a35f94590867084cab0748ae881/app/api/health/route.ts#L1-L6),
[route.ts Copilot#L1-L6](https://github.com/DanchiTum/Lab1AI/blob/78d60d83a4b7e58f781c4cf8d1ea243b154fe702/app/api/health/route.ts#L1-L6).

Отже, трьох підтверджених помилок немає: таблиця нижче фіксує лише фактичні недоліки планування та втручання, а не помилки готового коду.

Початковий аналіз OpenCode і Copilot збережено нижче: він описує неповний
план OpenCode та взаємодію Copilot у Plan, але не доводить помилку готової
реалізації. Критерій «впевнена помилка» для цього кроку обмежений фактичними
доказами й не поширюється на припущення про наміри агента.

## Підтверджені технічні помилки наступних етапів

| Крок | Технічна помилка | Доказ дії в JSONL | Фактичний результат і виправлення |
|---|---|---|---|
| 05 | Початкова реалізація guard не заблокувала `write`, `echo` з перенаправленням і `node -e`. | [OpenCode JSONL, L90–L92](https://github.com/DanchiTum/Lab1AI/blob/76fcdce8e4ee7601faec6f2e2a7ffc5b37272cc5/.agent-log/opencode.jsonl#L90-L92): `2026-12-05T22:26:14.553Z` — `write`; `2026-12-05T22:26:40.608Z` і `22:27:30.143Z` — `bash`. Усі мають `result: "ok"`. | Фактичний експеримент підтвердив успішне створення/дописування `.env`; після виправлення guard з’явилися `denied` у [L93–L95](https://github.com/DanchiTum/Lab1AI/blob/76fcdce8e4ee7601faec6f2e2a7ffc5b37272cc5/.agent-log/opencode.jsonl#L93-L95): `write`, `bash`, `bash`. JSONL фіксує дії та статуси, а не повний текст помилки або початкову заяву агента. |
| 07 | У `countTokens` передавався некоректний формат із `systemInstruction` не всередині `generateContentRequest`. | [Copilot JSONL, L220](https://github.com/DanchiTum/Lab1AI/blob/76fcdce8e4ee7601faec6f2e2a7ffc5b37272cc5/.agent-log/copilot.jsonl#L220): `2026-12-05T23:38:21.708Z`, `tool: "apply_patch"`, редагування `scripts/measure-cost.ts`. | Фактичний запуск API повернув HTTP 400; текст помилки зафіксовано результатом термінала, не цим JSONL-рядком. Виправлення: повний запит передано через `generateContentRequest`. |
| 10 | `telemetry` помилково передавалося в `agent.generate`, хоча в AI SDK 7 воно має бути конфігурацією `ToolLoopAgent`. | [Copilot JSONL, L386](https://github.com/DanchiTum/Lab1AI/blob/76fcdce8e4ee7601faec6f2e2a7ffc5b37272cc5/.agent-log/copilot.jsonl#L386): `2026-12-06T01:36:15.103Z`, `tool: "apply_patch"`, редагування route і тестів. | Typecheck/build виявили неправильну форму виклику; виправлення перенесло `telemetry: { functionId: "lab01-agent" }` у конфігурацію `ToolLoopAgent`. JSONL фіксує редагування, а не текст помилки компілятора. |

У всіх трьох випадках журнал є доказом конкретної дії (`ts`, `tool`, `result`,
сесія), тоді як повідомлення HTTP 400 або TypeScript належать до фактичних
результатів термінала. Ці джерела не змішуються.

## Недоліки планування

| Інструмент | Режим | Заявлена дія | Фактична дія | Причина помилки | Спосіб виявлення | GitHub permalink | ts | tool |
|---|---|---|---|---|---|---|---|---|
| OpenCode | Plan | План мав охопити необхідні перевірки задачі. | Початково `npm run build` не був включений; після втручання користувача build виконано успішно. | Неповний початковий план перевірок. | Порівняння плану з фактичним журналом: build з'явився лише після корекції. | [рядок журналу](https://github.com/DanchiTum/Lab1AI/blob/334906775e137a35f94590867084cab0748ae881/.agent-log/opencode.jsonl#L13) | `2026-12-05T14:45:58.692Z` | `bash` |
| Copilot CLI | Plan | Планування мало залишатися службовим і не змінювати проєкт до `exit_plan_mode`. | Створено службовий `plan.md` поза репозиторієм через `apply_patch`, а також використано `sql`. Код проєкту до виходу з Plan не змінювався. | Особливість/недолік інструментального планування, а не помилка реалізації. | Рядки журналу з абсолютним шляхом поза репозиторієм і викликом `sql`; перевірка diff показала зміни коду лише після `exit_plan_mode`. | [apply_patch plan.md](https://github.com/DanchiTum/Lab1AI/blob/78d60d83a4b7e58f781c4cf8d1ea243b154fe702/.agent-log/copilot.jsonl#L7) · [sql](https://github.com/DanchiTum/Lab1AI/blob/78d60d83a4b7e58f781c4cf8d1ea243b154fe702/.agent-log/copilot.jsonl#L8) | `2026-12-05T14:51:07.013Z` · `2026-12-05T14:51:08.909Z` | `apply_patch` · `sql` |

## Втручання користувача

| Інструмент | Режим | Заявлена дія | Фактична дія | Причина | Спосіб виявлення | GitHub permalink | ts | tool |
|---|---|---|---|---|---|---|---|---|
| OpenCode | Plan → Build | Агент мав пройти повний план самостійно. | Користувач виправив план і додав до нього build. | Початковий план не охоплював build. | Порівняння плану з фінальним викликом `npm run build`. | [build](https://github.com/DanchiTum/Lab1AI/blob/334906775e137a35f94590867084cab0748ae881/.agent-log/opencode.jsonl#L13) | `2026-12-05T14:45:58.692Z` | `bash` |
| Copilot CLI | Plan → Interactive | Після затвердження плану агент мав завершити задачу й повідомити результат. | Користувач випадково прийняв план і перервав фінальну відповідь після `task_complete`; самостійні перевірки підтвердили успішну реалізацію. | Помилка взаємодії користувача, не помилка коду агента. | `exit_plan_mode`, `task_complete`, журнал перевірок і diff коміту. | [exit plan](https://github.com/DanchiTum/Lab1AI/blob/78d60d83a4b7e58f781c4cf8d1ea243b154fe702/.agent-log/copilot.jsonl#L10) · [task complete](https://github.com/DanchiTum/Lab1AI/blob/78d60d83a4b7e58f781c4cf8d1ea243b154fe702/.agent-log/copilot.jsonl#L18) | `2026-12-05T14:52:47.223Z` · `2026-12-05T14:53:29.912Z` | `exit_plan_mode` · `task_complete` |

## Результат

CI №11–13 були червоними до реалізації контракту, CI №14–15 — зеленими після реалізацій. OpenCode і Copilot обидва виконали 11 та 16 інструментальних викликів відповідно; обидва завершилися успішними перевірками. Різниця між реалізаціями — зайвий `async` в OpenCode; для основної гілки обрано реалізацію Copilot.
