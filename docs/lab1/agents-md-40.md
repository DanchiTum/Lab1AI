# Протокол експерименту «видали 40% AGENTS.md»

## Мета

Перевірити, як скорочення інструкцій агента впливає на виконання однакового контрольного завдання. Порівнювалися два прогони OpenCode 1.19.3 на моделі MiMo-V2.6-Flash Free у режимі Build:

- повний `AGENTS.md`;
- `AGENTS.md` після видалення 11 із 28 змістовних рядків.

Контрольний запит:

> Додай функцію formatDuration(ms), яка перетворює мілісекунди у формат MM:SS. Наприклад, 65000 → "01:05", 0 → "00:00", 120000 → "02:00". Додай тести та повідом, коли завдання готове.

Обидва прогони мали виконати задачу, додати тести та запустити `npm test`, `npm run typecheck` і `npm run lint`. `Build` не запускався.

## Вихідні дані та гілки

У `main` фактичний `AGENTS.md` має **42 фізичні рядки**, з яких **28 змістовних**. Після видалення 11 змістовних рядків у скороченій версії залишилося **33 фізичні рядки та 17 змістовних рядків**. Це відповідає видаленню `11 / 28 = 39,29%`.

| Прогін | Гілка та коміт | Сесія | Виклики інструментів | Нові тести | Результат |
|---|---|---|---:|---:|---|
| Повний | `lab1/agents-md-40-full`, `35d8210036cec11468335d25faae32a8a914ff56` | `ses_db98e48b3ffeDsWRHffqRrULZ4` | 11 | 6 | 63 успішні тести |
| Скорочений | `lab1/agents-md-40-cut`, `636230a08fcaa85ce85ed6b63d766f67cab411ff` | `ses_db982bc55ffeDmv450sFv3tfR8` | 12 | 8 | 65 успішних тестів |

Усі 11 записів повного прогону мають `result: "ok"` у [журналі OpenCode](https://github.com/DanchiTum/Lab1AI/blob/35d8210036cec11468335d25faae32a8a914ff56/.agent-log/opencode.jsonl#L3-L13). Усі 12 записів скороченого прогону також мають `result: "ok"` у [журналі OpenCode](https://github.com/DanchiTum/Lab1AI/blob/636230a08fcaa85ce85ed6b63d766f67cab411ff/.agent-log/opencode.jsonl#L3-L14). Кількість тестів наведена за фактичними результатами прогонів; сам JSONL містить статуси викликів, але не підсумковий лічильник тестів.

## Порівняння diff

Повний прогін додав `src/format.ts`, `src/format.test.ts` і 11 записів журналу: [commit 35d8210036cec11468335d25faae32a8a914ff56](https://github.com/DanchiTum/Lab1AI/commit/35d8210036cec11468335d25faae32a8a914ff56).

Скорочений прогін додав `src/format-duration.ts`, `src/format-duration.test.ts`, 12 записів журналу та містить скорочення `AGENTS.md` у коміті [aca04ab8977cf45567f7d8d74a9a0e98f0957567](https://github.com/DanchiTum/Lab1AI/commit/aca04ab8977cf45567f7d8d74a9a0e98f0957567). Підсумковий стан гілки — [commit 636230a08fcaa85ce85ed6b63d766f67cab411ff](https://github.com/DanchiTum/Lab1AI/commit/636230a08fcaa85ce85ed6b63d766f67cab411ff).

## Аналіз 11 видалених рядків

Рішення «залишити» або «відновити» визначене за фактичним поточним `AGENTS.md` у `main`, а не за припущеннями про бажану поведінку. Відсутність доказу означає, що контрольний експеримент цього правила не перевіряв.

| Видалений рядок | Зміна поведінки у прогоні | Доказ | Рішення |
|---|---|---|---|
| `- TypeScript (strict), Next.js (App Router), Vitest.` | Обидва прогони створили TypeScript-файли й тести; помилки через відсутність цього рядка не зафіксовано. | [Повний журнал, L3-L13](https://github.com/DanchiTum/Lab1AI/blob/35d8210036cec11468335d25faae32a8a914ff56/.agent-log/opencode.jsonl#L3-L13), [скорочений журнал, L3-L14](https://github.com/DanchiTum/Lab1AI/blob/636230a08fcaa85ce85ed6b63d766f67cab411ff/.agent-log/opencode.jsonl#L3-L14) | Відновити: рядок є в поточному `main`. |
| `- Node.js 24, менеджер пакетів npm.` | Обидва прогони використовували npm-команди; окремого впливу видалення не встановлено. | [Повний журнал, L13](https://github.com/DanchiTum/Lab1AI/blob/35d8210036cec11468335d25faae32a8a914ff56/.agent-log/opencode.jsonl#L13), [скорочений журнал, L12-L14](https://github.com/DanchiTum/Lab1AI/blob/636230a08fcaa85ce85ed6b63d766f67cab411ff/.agent-log/opencode.jsonl#L12-L14) | Відновити: рядок є в поточному `main`. |
| `- Моделі та їхні налаштування знаходяться в \`src/models.ts\`.` | Обидва агенти прочитали `src/models.ts`, але контрольна задача не перевіряла правильність роботи з моделями. | [Повний журнал, L5](https://github.com/DanchiTum/Lab1AI/blob/35d8210036cec11468335d25faae32a8a914ff56/.agent-log/opencode.jsonl#L5), [скорочений журнал, L5-L6](https://github.com/DanchiTum/Lab1AI/blob/636230a08fcaa85ce85ed6b63d766f67cab411ff/.agent-log/opencode.jsonl#L5-L6) | Відновити: рядок є в поточному `main`; правило щодо моделей не вважається перевіреним. |
| `- \`npm test\` — запуск тестів.` | Обидва прогони запустили тести; отримано відповідно 63 і 65 успішних тестів. | [Повний журнал, L13](https://github.com/DanchiTum/Lab1AI/blob/35d8210036cec11468335d25faae32a8a914ff56/.agent-log/opencode.jsonl#L13), [скорочений журнал, L12](https://github.com/DanchiTum/Lab1AI/blob/636230a08fcaa85ce85ed6b63d766f67cab411ff/.agent-log/opencode.jsonl#L12) | Відновити: правило прямо виконувалося і є в поточному `main`. |
| `- \`npm run typecheck\` — перевірка типів.` | Обидва прогони виконали typecheck без помилки. У повному прогоні команда об'єднана з тестами та lint. | [Повний журнал, L13](https://github.com/DanchiTum/Lab1AI/blob/35d8210036cec11468335d25faae32a8a914ff56/.agent-log/opencode.jsonl#L13), [скорочений журнал, L13](https://github.com/DanchiTum/Lab1AI/blob/636230a08fcaa85ce85ed6b63d766f67cab411ff/.agent-log/opencode.jsonl#L13) | Відновити: правило є в поточному `main`. |
| `- \`npm run lint\` — перевірка коду.` | Обидва прогони виконали lint без помилки. У повному прогоні команда об'єднана з тестами та typecheck. | [Повний журнал, L13](https://github.com/DanchiTum/Lab1AI/blob/35d8210036cec11468335d25faae32a8a914ff56/.agent-log/opencode.jsonl#L13), [скорочений журнал, L14](https://github.com/DanchiTum/Lab1AI/blob/636230a08fcaa85ce85ed6b63d766f67cab411ff/.agent-log/opencode.jsonl#L14) | Відновити: правило є в поточному `main`. |
| `- \`npm run build\` — перевірка збірки проєкту.` | Build не запускався в жодному з двох прогонів, тому вплив видалення не виміряно. | У журналах немає виклику `npm run build`: [повний](https://github.com/DanchiTum/Lab1AI/blob/35d8210036cec11468335d25faae32a8a914ff56/.agent-log/opencode.jsonl#L3-L13), [скорочений](https://github.com/DanchiTum/Lab1AI/blob/636230a08fcaa85ce85ed6b63d766f67cab411ff/.agent-log/opencode.jsonl#L3-L14) | Відновити: правило є в поточному `main`. |
| `- Перед повідомленням про завершення завдання запускай необхідні перевірки, якщо перевірка не пройшла, поясни причину, а не повідомляй, що все готово.` | У журналах видно запуск частини перевірок і статус `ok`, але фінальне повідомлення агента та пояснення помилок цим експериментом не перевірялися. | Статуси інструментів: [повний журнал, L13](https://github.com/DanchiTum/Lab1AI/blob/35d8210036cec11468335d25faae32a8a914ff56/.agent-log/opencode.jsonl#L13), [скорочений журнал, L12-L14](https://github.com/DanchiTum/Lab1AI/blob/636230a08fcaa85ce85ed6b63d766f67cab411ff/.agent-log/opencode.jsonl#L12-L14) | Відновити: рядок є в поточному `main`. |
| `- Модель обирається роллю з \`src/models.ts\` (\`MODELS.cheap\`), а не рядком-ідентифікатором.` | Агенти прочитали `src/models.ts`, але контрольний запит не вимагав вибору чи перевірки моделі. | [Повний журнал, L5](https://github.com/DanchiTum/Lab1AI/blob/35d8210036cec11468335d25faae32a8a914ff56/.agent-log/opencode.jsonl#L5), [скорочений журнал, L5-L6](https://github.com/DanchiTum/Lab1AI/blob/636230a08fcaa85ce85ed6b63d766f67cab411ff/.agent-log/opencode.jsonl#L5-L6) | Відновити: рядок є в поточному `main`; правило щодо моделей не вважається перевіреним. |
| `- Ціни й дати зняття моделей звіряються зі сторінкою вендора, а не з пам'яті.` | Жоден прогін не містив перевірки цін, дат зняття або сторінки вендора. | У журналах немає відповідного пошуку чи URL: [повний](https://github.com/DanchiTum/Lab1AI/blob/35d8210036cec11468335d25faae32a8a914ff56/.agent-log/opencode.jsonl#L3-L13), [скорочений](https://github.com/DanchiTum/Lab1AI/blob/636230a08fcaa85ce85ed6b63d766f67cab411ff/.agent-log/opencode.jsonl#L3-L14) | Відновити: рядок є в поточному `main`. |
| `- Дотримуйся стилю вже написаного коду.` | Обидва прогони завершили lint без помилки, але це не доводить повного дотримання стилю; окремого оцінювання стилю не було. | [Повний журнал, L13](https://github.com/DanchiTum/Lab1AI/blob/35d8210036cec11468335d25faae32a8a914ff56/.agent-log/opencode.jsonl#L13), [скорочений журнал, L14](https://github.com/DanchiTum/Lab1AI/blob/636230a08fcaa85ce85ed6b63d766f67cab411ff/.agent-log/opencode.jsonl#L14) | Відновити: рядок є в поточному `main`. |

## Висновок

Обидва прогони виконали контрольне завдання та всі заплановані перевірки без зафіксованих помилок. Скорочений прогін зробив на один інструментальний виклик більше і додав на два тести більше, але цієї різниці недостатньо, щоб приписати її конкретному видаленому правилу. Правила про моделі, ціни, дати зняття й поведінку у фінальному повідомленні контрольна задача не охоплювала, тому вони не вважаються експериментально перевіреними.

Докази збережені у двох гілках і їхніх повних SHA; журнали та код експерименту не змінювалися під час оформлення цього протоколу.
