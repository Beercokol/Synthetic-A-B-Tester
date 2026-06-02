# Synthetic A/B Tester

Система оценки масштаба эффекта фичи на основе БФТ (бизнес-функциональных требований) из Confluence с использованием RAG (Retrieval-Augmented Generation) и LLM.

Пользователь вставляет ссылку на Confluence-страницу с БФТ → система загружает документ, классифицирует его, ищет похожие A/B-тесты в базе знаний, собирает контекст и генерирует оценку масштаба эффекта по шкале XS–XL с детальным обоснованием по 15 критериям.

---

## Содержание

- [Архитектура](#архитектура)
- [Стек технологий](#стек-технологий)
- [Начало работы](#начало-работы)
- [Переменные окружения](#переменные-окружения)
- [Скрипты](#скрипты)
- [Пайплайн ресёрча](#пайплайн-ресёрча)
- [Фичи — подробное описание](#фичи--подробное-описание)
  - [Frontend](#frontend)
  - [Backend](#backend)
- [Структура проекта](#структура-проекта)

---

## Архитектура

```mermaid
flowchart TB
    User[Пользователь] --> Frontend[Frontend — React + MUI]
    Frontend -->|POST /api/research/stream| Backend[Backend — NestJS]

    Backend -->|1. fetch_page| MCP[Confluence MCP Server]
    Backend -->|2. classify| LLM1[LLM — Классификация]
    Backend -->|3. search_similar| VDB[LanceDB — Векторный поиск]
    Backend -->|4. gather_context| MCP
    Backend -->|5. synthesize| LLM2[LLM — Генерация результата]

    MCP -->|JSON-RPC stdio| Confluence[Confluence API]
    VDB -->|Эмбеддинги| Transformers[Xenova/transformers]
    LLM1 -->|OpenAI-compatible API| LLMProvider[LLM-провайдер]
    LLM2 -->|OpenAI-compatible API| LLMProvider

    Backend -->|SSE-события| Frontend
    Frontend -->|Стриминг UI| User
```

---

## Стек технологий

### Frontend

| Технология | Версия | Назначение |
|---|---|---|
| React | 19 | UI-фреймворк |
| TypeScript | 6 | Типизация |
| Vite | 8 | Сборка и dev-сервер |
| MUI (Material UI) | 9 | Компонентная библиотека |
| React Router | 7 | Маршрутизация |
| React Compiler | 1.0 | Автоматическая оптимизация рендеров |
| Wretch | 3 | HTTP-клиент |

### Backend

| Технология | Версия | Назначение |
|---|---|---|
| NestJS | 11 | Серверный фреймворк |
| TypeScript | 5.7 | Типизация |
| Axios | 1.16 | HTTP-клиент для LLM API |
| LanceDB | — | Локальная векторная БД |
| @xenova/transformers | — | Локальные эмбеддинги |
| Zod | 4 | Валидация JSON-схем LLM-ответов |
| class-validator | 0.15 | Валидация DTO |

---

## Начало работы

### Предварительные требования

- Node.js >= 18
- pnpm
- Доступ к Confluence (для MCP-сервера)
- API-ключ LLM-провайдера (OpenAI-совместимый)

### Установка

```bash
# Клонировать репозиторий
git clone <repo-url>
cd synthetic-ab-tester

# Установить зависимости
pnpm install

# Создать .env файл в packages/backend/
cp packages/backend/.env.example packages/backend/.env
# Заполнить переменные окружения (см. ниже)
```

### Запуск

```bash
# Запуск frontend + backend параллельно
pnpm dev

# Или по отдельности
pnpm dev:frontend   # → http://localhost:5173
pnpm dev:backend    # → http://localhost:3001
```

### Подготовка базы знаний

```bash
cd packages/backend

# 1. Обогатить данные тестов через LLM + Confluence MCP
pnpm enrich

# 2. Построить векторную базу данных
pnpm build-vector-db
```

---

## Переменные окружения

Файл `packages/backend/.env`:

| Переменная | Обязательная | По умолчанию | Описание |
|---|---|---|---|
| `LLM_API_KEY` | ✅ | — | API-ключ LLM-провайдера |
| `LLM_BASE_URL` | ❌ | `https://api.openai.com/v1` | URL API LLM-провайдера |
| `LLM_MODEL` | ❌ | `gpt-4o` | Имя модели LLM |
| `CONFLUENCE_URL` | ✅ | — | Базовый URL Confluence (напр. `https://confluence.company.team`) |
| `CONFLUENCE_EMAIL` | ✅ | — | Email для Basic-авторизации в Confluence |
| `CONFLUENCE_TOKEN` | ✅ | — | API-токен Confluence |
| `MCP_CONFLUENCE_CMD` | ❌ | `sh` | Команда запуска MCP-сервера |
| `MCP_CONFLUENCE_ARG` | ❌ | `npx -y @mcp-servers/confluence@latest` | Аргумент команды MCP-сервера |
| `VECTOR_DB_PATH` | ❌ | `./data/vector-db` | Путь к директории LanceDB |
| `TEST_KB_PATH` | ❌ | `./data/tests-kb.json` | Путь к JSON-файлу базы тестов |

---

## Скрипты

### Корневые скрипты (pnpm)

```bash
pnpm dev            # Запуск frontend + backend параллельно
pnpm dev:frontend   # Только frontend (Vite dev-сервер)
pnpm dev:backend    # Только backend (NestJS --watch)
pnpm build          # Сборка всех пакетов
pnpm lint           # Линтинг всех пакетов
pnpm check          # Линтинг + проверка форматирования
```

### Скрипты Backend (packages/backend)

```bash
pnpm enrich             # Обогащение данных тестов через LLM + Confluence
pnpm build-vector-db    # Построение векторной БД (LanceDB) из обогащённых данных
```

---

## Пайплайн ресёрча

```mermaid
flowchart TD
    A:::accent0[1. fetch_page — Загрузка страницы] --> B:::accent1[2. classify — Классификация документа]
    B -->|БФТ| C:::accent2[3. search_similar — Поиск похожих тестов]
    B -->|Не БФТ| R[rejected — Документ отклонён]
    C --> D:::accent3[4. gather_context — Сбор контекста]
    D --> E:::accent4[5. synthesize — Синтез результата]
    E --> F[result — Финальный результат]

    style R fill:#ff5252,color:#fff
```

| Стадия | ID | Описание |
|---|---|---|
| Загрузка страницы | `fetch_page` | Получение текста Confluence-страницы через MCP-сервер |
| Классификация документа | `classify` | LLM определяет, является ли документ БФТ |
| Поиск похожих тестов | `search_similar` | Векторный семантический поиск в LanceDB |
| Сбор контекста | `gather_context` | Сбор дополнительного контекста из Confluence |
| Синтез результата | `synthesize` | LLM генерирует оценку масштаба по 15 критериям |

Если документ не прошёл классификацию — пайплайн отправляет событие `rejected` и останавливается. На любой стадии может произойти ошибка — она классифицируется по коду (`TIMEOUT`, `NETWORK`, `LLM_VALIDATION`, `LLM_API`, `CONFLUENCE`, `VECTOR_DB`, `UNKNOWN`).

---

## Фичи — подробное описание

### Frontend

#### 🎨 Тёмная / светлая тема

Поддержка переключения между тёмной и светлой темами с сохранением выбора в `localStorage`. При первом посещении тема определяется по системным настройкам (`prefers-color-scheme`).

- Компонент: `ThemeContext.tsx`
- Хук: `useColorMode()` — возвращает `{ mode, toggleColorMode }`
- Реализовано через MUI `ThemeProvider` + `CssBaseline`

#### 🔗 Умный ввод URL (Smart Input)

Поле ввода с валидацией Confluence-ссылок. Принимает только URL с доменом `confluence.vk.team`. Некорректные URL подсвечиваются ошибкой с подсказкой.

- Компонент: `features/smart-input/SmartInput.tsx`
- Автоматическое увеличение высоты поля по мере ввода (`fieldSizing: content`)
- Экспортирует `isUrlValid()` для проверки валидности URL

#### 📊 Отображение результата ресёрча (Research Result View)

Детальная визуализация результата анализа:

- **Класс масштаба** — Chip с цветом по шкале XS–XL
- **Вероятность совпадения** — прогресс-бар с процентами
- **Ожидаемое влияние на ARPU** — блок с оценками ARPU all users и ARPU app users
- **Обоснование по критериям** — структурированный список из 13 критериев с:
  - Оценкой 0/1/2 с цветовой полосой
  - Множителем веса (×N Chip)
  - Взвешенным баллом (= N Chip)
  - Текстовым обоснованием
- **Нормализация** — блок с кратким описанием: что меняется, для кого, где, частота
- **Штраф** — блок с отрицательным баллом (0…−8) и обоснованием
- **Итоговая оценка** — взвешенная сумма + штраф (из 50 баллов) + интервалы шкалы (XS: 0–10, S: 11–20, M: 21–35, L: 36–45, XL: 46–50)
- **Правила-исключения** — блок с применёнными правилами-потолками
- **Использованные тесты из базы знаний** — карточки с ID, названием и описанием
- **Метрики** — Chip-теги

Парсинг текста обоснования из LLM в структурированные данные (`parseDescription()`). Поддерживает fallback — если формат не распознан, отображается как простой текст.

- Компонент: `features/research-result/ResearchResultView.tsx`

#### ⏳ Прогресс пайплайна (Pipeline Progress)

Отображение текущего состояния пайплайна в реальном времени:

- Общий прогресс-бар с процентами
- Список из 5 стадий с иконками:
  - ⏸ Pending — серый кружок
  - 🔄 Active — вращающаяся иконка + подсветка строки
  - ✅ Completed — зелёная галочка + Chip с деталями
  - ❌ Failed — красная иконка ошибки
- Анимация вращения для активной стадии
- Адаптивная цветовая схема для тёмной/светлой темы

- Компонент: `shared/ui/PipelineProgress.tsx`

#### ❌ Обработка ошибок (Research Error)

Детальное отображение ошибок пайплайна:

- **Код ошибки** — Chip с цветом по типу (TIMEOUT — warning, NETWORK — error, LLM_API — error, LLM_VALIDATION — info, и т.д.)
- **Стадия ошибки** — Chip с названием этапа
- **Пользовательское сообщение** — описание проблемы
- **Рекомендация** — совет по решению проблемы (💡)
- **Технические детали** — раскрываемый блок с сырными данными ошибки
- **Повторить** — кнопка для повторного запуска пайплайна
- **Закрыть** — кнопка для dismissed ошибки

- Компонент: `features/research-error/ResearchError.tsx`

#### 📡 SSE-стриминг прогресса (useResearchStream)

Хук для подключения к серверному пайплайну через Server-Sent Events:

- Устанавливает POST-соединение к `/api/research/stream`
- Парсит SSE-события в реальном времени (`stage_started`, `stage_completed`, `rejected`, `result`, `error`)
- Управляет состоянием пайплайна: стадии, прогресс, результат, ошибка
- Поддержка отмены запроса через `AbortController`
- Автоматическое обновление прогресса по мере завершения стадий

- Хук: `shared/hooks/useResearchStream.ts`

#### ✍️ Стриминг текста (useStreamingText)

Хук для побуквенного отображения текста с эффектом «печатающей машинки»:

- Настраиваемая задержка между символами (по умолчанию 5мс)
- Поддержка нескольких текстовых потоков по ID
- Мигающий курсор во время стриминга
- Используется для анимации описания результата ресёрча

- Хук: `shared/hooks/useStreamingText.ts`

#### 🔔 Браузерные уведомления (useBrowserNotification)

Push-уведомления о завершении анализа:

- Запрос разрешения при монтировании компонента
- Уведомление показывается только когда вкладка не в фокусе
- Клик по уведомлению фокусирует вкладку
- Иконка уведомления — `favicon.svg`

- Хук: `shared/hooks/useBrowserNotification.ts`

#### 🧭 Навигация и Header

- Sticky AppBar с названием приложения
- Переключатель темы (иконка солнце/луна)
- Кнопка «На главную» на внутренних страницах
- Роуты: `/` (Главная) → `/research` (Ресёрч)

- Компонент: `shared/ui/Header.tsx`

#### 📋 Страница ресёрча (Research Page)

Основная рабочая страница:

- Поле ввода Confluence-URL с валидацией
- Поле «Дополнительная информация» (multiline, необязательное)
- Кнопка «Провести ресёрч» / «Отменить»
- Прогресс пайплайна (отображается во время работы)
- Ошибка (если пайплайн упал) с кнопками «Закрыть» / «Повторить»
- Результат анализа с анимацией стриминга описания

- Страница: `pages/research/ResearchPage.tsx`

---

### Backend

#### 🔌 SSE-эндпоинт стриминга прогресса

POST `/api/research/stream` — основной эндпоинт, стримящий прогресс пайплайна через SSE:

- Устанавливает SSE-заголовки (`Content-Type: text/event-stream`, `Cache-Control: no-cache`, `X-Accel-Buffering: no`)
- Принимает тело: `{ confluenceUrl: string, metrics?: string[], additionalInfo?: string }`
- Отправляет SSE-события: `stage_started` → `stage_completed` → `result` / `rejected` / `error`
- При разрыве соединения клиентом — отписывается от Observable

- Контроллер: `research/research.controller.ts`

#### 🔄 Синхронный эндпоинт (обратная совместимость)

POST `/api/research` — старый синхронный вариант, возвращает полный результат без стриминга прогресса.

#### 🤖 Confluence MCP Service

Интеграция с Confluence через MCP (Model Context Protocol) сервер:

- Запуск MCP-сервера как дочернего процесса (stdio transport)
- JSON-RPC 2.0 протокол для взаимодействия
- Ленивое подключение — процесс стартует при первом запросе
- Извлечение `pageId` из Confluence URL (параметр `pageId`, паттерн `/pages/.../\d+`)
- Автоопределение имени инструмента из списка доступных (`confluence_get_page`, `get_page`, `getPage`, `read_page`)
- Таймаут запросов 60 секунд
- Graceful shutdown — убийство процесса при уничтожении модуля

- Сервис: `research/services/confluence-mcp.service.ts`

#### 🧠 LLM Service

Работа с LLM через OpenAI-совместимый API:

- **Классификация документа** — определяет, является ли текст БФТ (YES/NO)
- **Генерация результата** — оценивает масштаб фичи по 15 критериям со шкалой XS–XL
- Zod-валидация JSON-ответа LLM (проверка структуры, диапазонов значений, enum для ScaleClass)
- Автоочистка markdown-обёрток (```json ... ```) из ответа LLM
- Ретри с экспоненциальной задержкой (3 попытки, 1s → 2s)
- Таймаут 4 минуты на запрос

- Сервис: `research/services/llm.service.ts`

#### 🔍 Векторный семантический поиск (Vector Knowledge Base)

Поиск похожих A/B-тестов на основе эмбеддингов:

- **LanceDB** — локальная векторная база данных
- **Xenova/paraphrase-multilingual-MiniLM-L12-v2** — модель эмбеддингов (384 измерения), работает локально без API
- Ленивая загрузка модели — не блокирует старт приложения
- Top-K поиск по косинусному сходству
- Возвращает результаты с метрикой расстояния (`_distance`)

- Сервис: `research/services/vector-knowledge-base.service.ts`

#### 📚 Keyword-поиск (Test Knowledge Base)

Fallback-сервис поиска по базе тестов на основе Jaccard-подобия токенов:

- Загрузка JSON-файла в память при старте
- Токенизация с поддержкой Unicode (`\p{L}`, `\p{N}`)
- Jaccard-коэффициент для ранжирования
- Используется как заглушка, если векторная БД не инициализирована

- Сервис: `research/services/test-knowledge-base.service.ts`

#### 🎼 Оркестратор пайплайна (Research Orchestrator)

Главный фасад, координирующий весь пайплайн:

- 5-шаговый конвейер: fetch → classify → search → gather → synthesize
- SSE-стриминг прогресса через RxJS `Subject`
- Классификация ошибок по кодам (TIMEOUT, NETWORK, LLM_API, LLM_VALIDATION, LLM_EMPTY, CONFLUENCE, VECTOR_DB, UNKNOWN)
- Пользовательские сообщения об ошибках для каждого кода и стадии
- Автоотклонение не-БФТ документов
- Формирование контекста для LLM: исходный документ + доп. информация + целевые метрики + похожие тесты

- Сервис: `research/services/research-orchestrator.service.ts`

#### 📊 API метрик

GET `/api/metrics` — возвращает список доступных метрик для анализа:

- CTR (Click-Through Rate)
- Конверсия
- Удержание (Retention)
- Длительность сессии
- Показатель отказов
- ARPU

- Контроллер: `metrics/metrics.controller.ts`

#### 🔧 Скрипт обогащения данных (enrich-tests)

Обогащение базы A/B-тестов через LLM + Confluence MCP:

- Читает `data/tests-kb.json` → для каждого теста запрашивает LLM
- LLM ищет документы в Confluence по названию/ID теста и извлекает: проблему, гипотезу, аудиторию, выводы
- Результат: `data/tests-kb-enriched.json` с полем `enriched_description`
- Идемпотентность — при перезапуске пропускает уже обработанные записи
- Чекпоинты каждые 20 записей
- Конкурентность: 5 параллельных запросов (p-limit)
- Ретри LLM: 3 попытки

```bash
cd packages/backend && pnpm enrich
```

#### 🏗️ Скрипт построения векторной БД (build-vector-db)

Создание LanceDB на основе обогащённых данных:

- Читает `data/tests-kb-enriched.json`
- Генерирует эмбеддинги локально через `Xenova/paraphrase-multilingual-MiniLM-L12-v2`
- Сериализация всех полей теста в текст для эмбеддинга (включая enriched_description, метрики, p-values)
- Сохраняет в `data/vector-db/` (LanceDB)
- Тестовый поиск «изменение цвета кнопки» для верификации

```bash
cd packages/backend && pnpm build-vector-db
```

---

## Структура проекта

```
synthetic-ab-tester/
├── package.json                    # Корневой monorepo-конфиг
├── packages/
│   ├── frontend/
│   │   ├── src/
│   │   │   ├── main.tsx            # Точка входа
│   │   │   ├── app/
│   │   │   │   ├── App.tsx         # Роутинг + Header
│   │   │   │   ├── ThemeContext.tsx # Тёмная/светлая тема
│   │   │   │   └── index.ts
│   │   │   ├── features/
│   │   │   │   ├── smart-input/    # Валидация Confluence URL
│   │   │   │   ├── research-result/# Визуализация результата
│   │   │   │   ├── research-error/ # Отображение ошибок
│   │   │   │   └── metrics-select/ # Выбор метрик (мульти-селект)
│   │   │   ├── pages/
│   │   │   │   ├── home/           # Главная страница
│   │   │   │   └── research/       # Страница ресёрча
│   │   │   └── shared/
│   │   │       ├── api/            # HTTP-клиент (wretch)
│   │   │       ├── hooks/          # useResearchStream, useStreamingText, useBrowserNotification
│   │   │       ├── types/          # TypeScript-типы: pipeline, research, metrics
│   │   │       └── ui/             # Header, PipelineProgress
│   │   ├── vite.config.ts          # Vite + React Compiler + proxy → backend
│   │   └── package.json
│   └── backend/
│       ├── src/
│       │   ├── main.ts             # NestJS bootstrap
│       │   ├── app.module.ts       # Корневой модуль
│       │   ├── common/
│       │   │   └── types.ts        # Общие типы: SSE-события, ResearchResult, ScaleClass
│       │   ├── research/
│       │   │   ├── research.controller.ts  # REST + SSE эндпоинты
│       │   │   ├── research.module.ts      # DI-модуль
│       │   │   ├── dto/
│       │   │   │   └── conduct-research.dto.ts  # Валидация входных данных
│       │   │   ├── schemas/
│       │   │   │   └── research-result.schema.ts  # Zod-схема LLM-ответа
│       │   │   └── services/
│       │   │       ├── confluence-mcp.service.ts          # Confluence через MCP
│       │   │       ├── llm.service.ts                     # LLM API + валидация
│       │   │       ├── research-orchestrator.service.ts   # Пайплайн-оркестратор
│       │   │       ├── vector-knowledge-base.service.ts   # LanceDB + эмбеддинги
│       │   │       └── test-knowledge-base.service.ts     # Keyword-поиск
│       │   └── metrics/
│       │       ├── metrics.controller.ts  # GET /api/metrics
│       │       ├── metrics.module.ts
│       │       └── metrics.service.ts     # Статичный список метрик
│       ├── data/
│       │   ├── tests-kb.json           # Исходная база A/B-тестов
│       │   ├── tests-kb-enriched.json  # Обогащённая база (после enrich)
│       │   └── vector-db/              # LanceDB (после build-vector-db)
│       ├── scripts/
│       │   ├── enrich-tests.ts         # Обогащение данных через LLM
│       │   └── build-vector-db.ts      # Построение векторной БД
│       └── package.json
└── README.md
```
