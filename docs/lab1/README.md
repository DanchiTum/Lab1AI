# Лабораторна №1

Документація експериментів з агентами, інструментами, витратами токенів і
трасуванням. Повний пакет доказів буде оформлено на кроці 11.

## Розгортання та трасування

### Розгортання

Застосунок розгорнуто на **Vercel Hobby**:

- [laba1ai.vercel.app](https://laba1ai.vercel.app)
- POST-маршрут агента: [`https://laba1ai.vercel.app/api/agent`](https://laba1ai.vercel.app/api/agent)

Приклад виклику через PowerShell із JSON і UTF-8:

```powershell
$body = @{ prompt = 'Котра зараз година?' } | ConvertTo-Json
$bytes = [System.Text.Encoding]::UTF8.GetBytes($body)
Invoke-RestMethod `
  -Uri 'https://laba1ai.vercel.app/api/agent' `
  -Method Post `
  -ContentType 'application/json; charset=utf-8' `
  -Body $bytes
```

### Трасування

Трасування налаштовано через **Langfuse Cloud Hobby** у європейському
регіоні. Для запитів використано **Gemini 3.8 Flash, Free Tier**.
Ідентифікатор telemetry-функції: `lab01-agent`.

Скріншоти збережено з фактичними назвами файлів:

- [`traces-list.png`](traces/traces-list.png)
- [`trace-local.png`](traces/trace-local.png)
- [`trace-1.png`](traces/trace-1.png)
- [`trace-2.png`](traces/trace-2.png)
- [`trace-3.png`](traces/trace-3.png)

### Хмарні запити 2026-12-06

| № | Запит | Вхідні | Вихідні | Усього | Час, с | Виклик `getTime` | $ за прайсом |
|---:|---|---:|---:|---:|---:|---|---:|
| 1 | Поточний час | 223 | 155 | 378 | 24.30 | Так | 0.000749 |
| 2 | До півночі | 267 | 780 | 1047 | 41.07 | Так | 0.003125 |
| 3 | Привітання | 63 | 216 | 279 | 12.71 | Ні | 0.000857 |
| **Разом** |  | **553** | **1151** | **1704** |  |  | **0.004731** |

Фактична вартість API — **$0** (Free Tier). Langfuse відображає розрахункову
вартість за прайсом.

Реалізацію зафіксовано комітом `cac6c5a`.

- [CI кроку 09](https://github.com/DanchiTum/Lab1AI/actions/runs/47592879668)
- [CI кроку 10](https://github.com/DanchiTum/Lab1AI/actions/runs/47594317421)

## Відомості про роботу

- **Студент:** Тимків Данил
- **Група:** 4CS-41
- **Репозиторій:** [DanchiTum/Lab1AI](https://github.com/DanchiTum/Lab1AI)
- **Назва:** Лабораторна робота №1 з агентної інженерії

## Інструменти

- OpenCode **1.19.3**
- GitHub Copilot CLI **1.0.120**
- Next.js **16.5.0**, AI SDK **7.1.1**, Ollama Qwen3:4b

## Як запустити у двох інструментах

OpenCode запускається командою:

```powershell
opencode
```

Для контрольних реалізацій використовується режим **Plan → Build**; політики
та MCP читаються з [`opencode.json`](../../opencode.json).

Copilot CLI запускається командою:

```powershell
copilot
```

Для контрольних реалізацій використовується **Plan → Interactive**: після
`exit_plan_mode` агент переходить до виконання. Журналювання підключене через
[Copilot hook](../../.github/hooks/agent-log.json).

Для власного циклу та локального порівняння використовувалися команди:

```powershell
npx tsx scripts/measure-loop.ts ollama-messages 1
npx tsx scripts/measure-loop.ts gemini 1
npx tsx scripts/measure-loop.ts openrouter 1
npx tsx src/agent/agent-aisdk.ts "Котра зараз година?"
```

## Зміст пакета доказів

- [agents-md-40.md](agents-md-40.md) — експеримент зі скороченням `AGENTS.md`;
- [autonomy-log.md](autonomy-log.md) — хронологія сесій, втручань і рівнів
  автономності;
- [comparison.md](comparison.md) — порівняння агентів і власних циклів;
- [confident-errors.md](confident-errors.md) — аналіз технічних помилок;
- [context-cost.md](context-cost.md) — вимірювання Context7;
- [cost.md](cost.md) — токени й вартість моделей;
- [intro-draft.md](intro-draft.md) — чернетка вступу курсової;
- [model-decision.md](model-decision.md) — обґрунтування вибору моделі;
- [portability.md](portability.md) — переносність процесу;
- [skill-trigger.md](skill-trigger.md) — перевірка автоматичного спрацювання
  навички.

Додаткові докази: [`e2e-home.png`](e2e-home.png), [трасування](traces/),
[OpenCode JSONL](https://github.com/DanchiTum/Lab1AI/blob/76fcdce8e4ee7601faec6f2e2a7ffc5b37272cc/.agent-log/opencode.jsonl),
[Copilot JSONL](https://github.com/DanchiTum/Lab1AI/blob/76fcdce8e4ee7601faec6f2e2a7ffc5b37272cc/.agent-log/copilot.jsonl),
[agent-loop JSONL](https://github.com/DanchiTum/Lab1AI/blob/76fcdce8e4ee7601faec6f2e2a7ffc5b37272cc/.agent-log/agent-loop.jsonl).

Пов'язані skills і hooks:

- [`add-api-route`](../../.agents/skills/add-api-route/SKILL.md);
- [`agent-log.js`](../../.opencode/plugins/agent-log.js);
- [`guard-env.js`](../../.opencode/plugins/guard-env.js);
- [`opencode.json`](../../opencode.json);
- [`agent-log.json`](../../.github/hooks/agent-log.json).

## Гілки експериментів

Експеримент скорочення `AGENTS.md`:

- [`lab1/agents-md-40-full`](https://github.com/DanchiTum/Lab1AI/tree/lab1/agents-md-40-full);
- [`lab1/agents-md-40-cut`](https://github.com/DanchiTum/Lab1AI/tree/lab1/agents-md-40-cut).

Реалізація health:

- [`lab1/health-opencode`](https://github.com/DanchiTum/Lab1AI/tree/lab1/health-opencode);
- [`lab1/health-copilot`](https://github.com/DanchiTum/Lab1AI/tree/lab1/health-copilot);
- [`lab1/health-loop`](https://github.com/DanchiTum/Lab1AI/tree/lab1/health-loop).

## CI та розгортання

- Червоний контракт до реалізації:
  [CI](https://github.com/DanchiTum/Lab1AI/actions/runs/47531156000)
- OpenCode:
  [CI](https://github.com/DanchiTum/Lab1AI/actions/runs/47532723632)
- Copilot:
  [CI](https://github.com/DanchiTum/Lab1AI/actions/runs/47533368315)
- Playwright:
  [CI](https://github.com/DanchiTum/Lab1AI/actions/runs/47581564407)
- Власний агент:
  [CI](https://github.com/DanchiTum/Lab1AI/actions/runs/47590886450)
- AI SDK:
  [CI](https://github.com/DanchiTum/Lab1AI/actions/runs/47592879668)
- Трасування:
  [CI](https://github.com/DanchiTum/Lab1AI/actions/runs/47594317421)
- Останній підтверджений зелений main:
  [CI](https://github.com/DanchiTum/Lab1AI/actions/runs/47596851945)

Команда API-виклику та посилання на розгортання наведені в розділі
[«Розгортання та трасування»](#розгортання-та-трасування). Скріншоти трас
мають фактичні назви `traces-list.png`, `trace-local.png`, `trace-1.png`,
`trace-2.png` і `trace-3.png`.

## Невиконані зовнішні вимоги

- перевірка guard одногрупником не проводилася;
- Pull Request із поганим патчем від викладача ще не отримано;
- фінальний CI буде перевірено після завершального коміту.

Початковий червоний контракт є окремим етапом перевірки до реалізації і не
видається за поганий патч викладача.
