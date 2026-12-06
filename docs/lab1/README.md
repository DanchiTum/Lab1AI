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
