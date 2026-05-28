/**
 * Скрипт обогащения данных A/B-тестов через LLM + Confluence MCP.
 *
 * Идемпотентность: прерывание и перезапуск безопасны —
 * скрипт читает выходной файл (если есть), пропускает уже обработанные записи,
 * и каждые 20 успешных обработок сохраняет прогресс.
 *
 * Поле enriched_description — результат работы LLM.
 * Если LLM вернула EMPTY → поле становится "".
 * Если запрос упал с ошибкой → поле не заполняется (попробует снова при перезапуске).
 *
 * Usage: npx tsx scripts/enrich-tests.ts
 */

import { readFile, writeFile } from "fs/promises";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import axios from "axios";

// ─── .env loader (inline, без зависимости dotenv) ─────────────────────

function loadEnvFile(filePath: string): void {
  try {
    const content = readFileSync(filePath, "utf-8");
    for (const line of content.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIndex = trimmed.indexOf("=");
      if (eqIndex === -1) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      let value = trimmed.slice(eqIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  } catch {
    // .env файл не найден — переменные могут быть в shell
  }
}

const __envDir = dirname(fileURLToPath(import.meta.url));
loadEnvFile(resolve(__envDir, "../.env"));

// ─── Логгер ───────────────────────────────────────────────────────────

function ts(): string {
  return new Date().toISOString().slice(11, 23);
}

function log(level: string, context: string, msg: string): void {
  const prefix = `[${ts()}] [${level}]`;
  console.log(context ? `${prefix} [${context}] ${msg}` : `${prefix} ${msg}`);
}

function logInfo(context: string, msg: string): void {
  log("INFO", context, msg);
}
function logWarn(context: string, msg: string): void {
  log("WARN", context, msg);
}
function logError(context: string, msg: string): void {
  log("ERROR", context, msg);
}

// ─── Конфигурация ────────────────────────────────────────────────────

const __dirname = dirname(fileURLToPath(import.meta.url));
const INPUT_FILE = resolve(__dirname, "../data/tests-kb.json");
const OUTPUT_FILE = resolve(__dirname, "../data/tests-kb-enriched.json");
const CONCURRENCY_LIMIT = 5;
const CHECKPOINT_EVERY = 20;
const LLM_TIMEOUT_MS = 120_000;
const LLM_RETRIES = 3;

// ─── Env ──────────────────────────────────────────────────────────────

const LLM_API_KEY = process.env.LLM_API_KEY ?? "";
const LLM_BASE_URL = process.env.LLM_BASE_URL ?? "https://api.openai.com/v1";
const LLM_MODEL = process.env.LLM_MODEL ?? "gpt-4o";

// ─── p-limit (inline) ────────────────────────────────────────────────

function pLimit(concurrency: number) {
  let activeCount = 0;
  const queue: Array<() => void> = [];

  function next() {
    if (queue.length > 0 && activeCount < concurrency) {
      activeCount++;
      const fn = queue.shift()!;
      fn();
    }
  }

  return function limit<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const run = async () => {
        try {
          const result = await fn();
          resolve(result);
        } catch (err) {
          reject(err);
        } finally {
          activeCount--;
          next();
        }
      };

      if (activeCount < concurrency) {
        activeCount++;
        run();
      } else {
        queue.push(run);
      }
    });
  };
}

const limit = pLimit(CONCURRENCY_LIMIT);

// ─── Типы ─────────────────────────────────────────────────────────────

interface TestEntry {
  ab_test_id: number;
  name: string;
  start_date: string;
  end_date: string;
  description: string;
  conclusion: string | null;
  result_label: string | null;
  metrics_values: Record<string, number | null>;
  metrics_p_values: Record<string, number | null>;
  enriched_description?: string;
}

// ─── Системный промпт ─────────────────────────────────────────────────

const SYSTEM_PROMPT = `Ты — ассистент-аналитик A/B-тестирования. Твоя задача — найти и проанализировать информацию об A/B-тесте в Confluence.

АЛГОРИТМ (СТРОГО):

Шаг 1. Поиск документов.
Используй инструмент Confluence MCP для поиска всех документов, в содержании которых есть название теста.
Если по названию ничего не найдено — попробуй поиск по ID теста.
Если ничего не найдено — верни ровно одно слово: EMPTY

Шаг 2. Анализ найденных документов.
Прочитай содержимое найденных документов и извлеки следующую информацию (если она есть):
- Какую проблему решали
- Какая была гипотеза решения / описание фичи
- На какую аудиторию катили тест
- Выводы по тесту и результаты теста

ПРАВИЛА ФОРМАТИРОВАНИЯ (СТРОГО):
1. Верни ТОЛЬКО структурированный текст описания — без вводных слов, без пояснений, без "Я нашла...", "Вот описание..." и т.д.
2. Никаких markdown-обёрток, кавычек или лишнего форматирования.
3. Если по какому-то пункту информации нет — просто пропусти его, не пиши "информация отсутствует".
4. Ответ должен быть на русском языке.`;

// ─── Глобальные счётчики ──────────────────────────────────────────────

let totalProcessedThisRun = 0;
let totalEmptyThisRun = 0;
let totalErrorsThisRun = 0;
let totalSkippedThisRun = 0;

// ─── LLM-вызов ────────────────────────────────────────────────────────

async function callLlm(userPrompt: string, testId: number): Promise<string> {
  const startTime = performance.now();

  const { data } = await axios.post(
    `${LLM_BASE_URL}/chat/completions`,
    {
      model: LLM_MODEL,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.2,
    },
    {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${LLM_API_KEY}`,
      },
      timeout: LLM_TIMEOUT_MS,
    },
  );

  const elapsed = Math.round(performance.now() - startTime);
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(`LLM вернула пустой ответ (${elapsed}ms)`);
  }

  return content.trim();
}

// ─── Получение описания для теста ─────────────────────────────────────

async function fetchEnrichedDescription(
  test: TestEntry,
): Promise<string | undefined> {
  const userPrompt = `A/B тест: ID=${test.ab_test_id}, название="${test.name}".
Период: ${test.start_date} — ${test.end_date}. Краткое описание: ${test.description}.

Выполни алгоритм:
1. Найди в Confluence все документы, где упоминается название теста или его ID.
2. Проанализируй найденные документы и извлеки: проблему, гипотезу/фичу, аудиторию, выводы и результаты.
3. Верни структурированное описание. Если документов нет — верни EMPTY.`;

  for (let attempt = 0; attempt <= LLM_RETRIES; attempt++) {
    try {
      const resultText = await callLlm(userPrompt, test.ab_test_id);
      return resultText === "EMPTY" ? "" : resultText;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);

      if (attempt < LLM_RETRIES) {
        logWarn(
          "TEST",
          `${test.ab_test_id}: попытка ${attempt + 1}/${LLM_RETRIES + 1} не удалась — повторяю...`,
        );
        continue;
      }

      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const code = error.code ?? "NO_CODE";
        logError(
          "TEST",
          `${test.ab_test_id}: ${code} ${status ?? ""} — ${message}`,
        );
      } else {
        logError("TEST", `${test.ab_test_id}: ${message}`);
      }
      return undefined;
    }
  }
  return undefined;
}

// ─── Сохранение файла ─────────────────────────────────────────────────

async function saveCheckpoint(tests: TestEntry[]): Promise<void> {
  const json = JSON.stringify(tests, null, 2);
  await writeFile(OUTPUT_FILE, json, "utf-8");

  const enriched = tests.filter(
    (t) => t.enriched_description !== undefined,
  ).length;
  const pending = tests.filter(
    (t) => t.enriched_description === undefined,
  ).length;
  logInfo(
    "CHECKPOINT",
    `Сохранено ${tests.length} записей (обогащено=${enriched}, ожидает=${pending})`,
  );
}

// ─── Main ─────────────────────────────────────────────────────────────

async function main() {
  const globalStart = performance.now();

  if (!LLM_API_KEY) {
    logError(
      "CONFIG",
      "LLM_API_KEY не задан. Установи переменную окружения LLM_API_KEY.",
    );
    process.exit(1);
  }

  logInfo(
    "START",
    `model=${LLM_MODEL} concurrency=${CONCURRENCY_LIMIT} checkpoint_every=${CHECKPOINT_EVERY}`,
  );

  // ── Чтение данных ──
  let tests: TestEntry[];

  try {
    const raw = await readFile(OUTPUT_FILE, "utf-8");
    tests = JSON.parse(raw) as TestEntry[];
    logInfo("IO", `Продолжаю из ${OUTPUT_FILE} (${tests.length} записей)`);
  } catch {
    try {
      const raw = await readFile(INPUT_FILE, "utf-8");
      tests = JSON.parse(raw) as TestEntry[];
      logInfo("IO", `Новый запуск из ${INPUT_FILE} (${tests.length} записей)`);
    } catch (inputErr) {
      const inputMsg =
        inputErr instanceof Error ? inputErr.message : String(inputErr);
      logError("IO", `Не удалось прочитать исходный файл: ${inputMsg}`);
      process.exit(1);
    }
  }

  // ── Статистика до обработки ──
  const alreadyProcessed = tests.filter(
    (t) => t.enriched_description !== undefined,
  ).length;
  const pending = tests.filter(
    (t) => t.enriched_description === undefined,
  ).length;

  logInfo(
    "STATS",
    `Всего=${tests.length} обработано=${alreadyProcessed} ожидает=${pending}`,
  );

  if (pending === 0) {
    logInfo("MAIN", "Все тесты уже обработаны");
    return;
  }

  // ── Обработка ──
  let processedCount = 0;

  const tasks = tests.map((test) =>
    limit(async () => {
      if (test.enriched_description !== undefined) {
        totalSkippedThisRun++;
        return;
      }

      const result = await fetchEnrichedDescription(test);

      if (result !== undefined) {
        test.enriched_description = result;
        processedCount++;
        totalProcessedThisRun++;

        const progress = alreadyProcessed + processedCount;
        if (result === "") {
          totalEmptyThisRun++;
          logInfo(
            "TEST",
            `${test.ab_test_id} EMPTY [${progress}/${tests.length}]`,
          );
        } else {
          logInfo(
            "TEST",
            `${test.ab_test_id} OK (${result.length} симв.) [${progress}/${tests.length}]`,
          );
        }

        if (processedCount % CHECKPOINT_EVERY === 0) {
          await saveCheckpoint(tests);
        }
      } else {
        totalErrorsThisRun++;
        logWarn(
          "TEST",
          `${test.ab_test_id} ошибка — будет повтор при перезапуске`,
        );
      }
    }),
  );

  await Promise.all(tasks);

  // ── Финальное сохранение ──
  await saveCheckpoint(tests);

  // ── Финальный отчёт ──
  const totalElapsed = Math.round(performance.now() - globalStart);
  const totalEnriched = tests.filter(
    (t) => t.enriched_description !== undefined,
  ).length;
  const totalWithText = tests.filter(
    (t) => t.enriched_description && t.enriched_description.trim(),
  ).length;
  const totalEmptyField = tests.filter(
    (t) => t.enriched_description === "",
  ).length;
  const totalNotProcessed = tests.filter(
    (t) => t.enriched_description === undefined,
  ).length;

  logInfo(
    "RESULT",
    `За ${(totalElapsed / 1000).toFixed(1)}s: обработано=${totalProcessedThisRun} (EMPTY=${totalEmptyThisRun}) ошибок=${totalErrorsThisRun} пропущено=${totalSkippedThisRun}`,
  );
  logInfo(
    "RESULT",
    `Итого: ${totalEnriched}/${tests.length} (${((totalEnriched / tests.length) * 100).toFixed(1)}%) — с текстом=${totalWithText} EMPTY=${totalEmptyField} не обработано=${totalNotProcessed}`,
  );

  if (totalNotProcessed > 0) {
    logWarn(
      "RESULT",
      `${totalNotProcessed} необработанных тестов — перезапусти скрипт для повторной попытки`,
    );
  } else {
    logInfo("RESULT", "Все тесты обработаны");
  }
}

main().catch((err) => {
  logError("FATAL", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
