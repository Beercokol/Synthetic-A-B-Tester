/**
 * Скрипт для построения локальной векторной базы данных (LanceDB)
 * на основе файла tests-kb-enriched.json.
 *
 * Генерирует эмбеддинги локально через @xenova/transformers (без внешних API),
 * сохраняет векторы в LanceDB для последующего семантического поиска.
 *
 * Usage: npx tsx scripts/build-vector-db.ts
 */

import { readFile } from "fs/promises";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import * as lancedb from "@lancedb/lancedb";
import { pipeline } from "@xenova/transformers";

// ─── .env loader ──────────────────────────────────────────────────────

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
    // .env not found — vars may be in shell
  }
}

const __envDir = dirname(fileURLToPath(import.meta.url));
loadEnvFile(resolve(__envDir, "../.env"));

// ─── Logger ───────────────────────────────────────────────────────────

function ts(): string {
  return new Date().toISOString().slice(11, 23);
}

function logInfo(msg: string): void {
  console.log(`[${ts()}] [INFO] ${msg}`);
}

function logError(msg: string): void {
  console.error(`[${ts()}] [ERROR] ${msg}`);
}

// ─── Config ───────────────────────────────────────────────────────────

const __dirname = dirname(fileURLToPath(import.meta.url));
const ENRICHED_FILE = resolve(__dirname, "../data/tests-kb-enriched.json");
const DB_PATH = resolve(__dirname, "../data/vector-db");
const TABLE_NAME = "ab_tests";
const MODEL_NAME = "Xenova/paraphrase-multilingual-MiniLM-L12-v2";

// ─── Types ────────────────────────────────────────────────────────────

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

interface VectorRecord {
  id: number;
  vector: number[];
  name: string;
  description: string;
  enriched_description: string;
  start_date: string;
  end_date: string;
  conclusion: string;
  result_label: string;
  metrics_values: string;
  metrics_p_values: string;
}

// ─── Сериализация объекта теста в текст для эмбеддинга ────────────────

/**
 * Превращает ВСЕ поля объекта теста в одну строку.
 * null / undefined значения пропускаются, чтобы не засорять эмбеддинг шумом.
 * Вложенные объекты (metrics_values, metrics_p_values) разворачиваются в плоские key: value.
 */
function serializeTestForEmbedding(test: TestEntry): string {
  const parts: string[] = [];

  // Скалярные поля в порядке следования в JSON
  const scalarFields: { key: keyof TestEntry; label: string }[] = [
    { key: "ab_test_id", label: "ID" },
    { key: "name", label: "Название" },
    { key: "start_date", label: "Начало" },
    { key: "end_date", label: "Конец" },
    { key: "description", label: "Описание" },
    { key: "conclusion", label: "Заключение" },
    { key: "result_label", label: "Результат" },
    { key: "enriched_description", label: "Подробности" },
  ];

  for (const { key, label } of scalarFields) {
    const val = test[key];
    if (val !== null && val !== undefined && val !== "") {
      parts.push(`${label}: ${val}`);
    }
  }

  // Вложенные объекты — плоско, только не-null значения
  const nestedSections: { key: keyof TestEntry; label: string }[] = [
    { key: "metrics_values", label: "Метрики" },
    { key: "metrics_p_values", label: "P-значения" },
  ];

  for (const { key, label } of nestedSections) {
    const obj = test[key] as Record<string, number | null> | undefined;
    if (!obj) continue;
    const entries = Object.entries(obj).filter(
      ([, v]) => v !== null && v !== undefined,
    );
    if (entries.length === 0) continue;
    const flat = entries.map(([k, v]) => `${k}: ${v}`).join(", ");
    parts.push(`${label}: ${flat}`);
  }

  return parts.join(". ");
}

// ─── Main ─────────────────────────────────────────────────────────────

async function main() {
  const globalStart = performance.now();

  // 1. Load data
  logInfo(`Reading data from ${ENRICHED_FILE}...`);
  const rawData = await readFile(ENRICHED_FILE, "utf-8");
  const tests: TestEntry[] = JSON.parse(rawData);
  logInfo(`Loaded ${tests.length} test entries`);

  // 2. Initialize embedding model
  logInfo(`Loading embedding model: ${MODEL_NAME}...`);
  logInfo("(First run will download the model — this may take a few minutes)");
  const embedder = await pipeline("feature-extraction", MODEL_NAME);
  logInfo("Model loaded successfully");

  // 3. Connect to LanceDB
  logInfo(`Connecting to LanceDB at ${DB_PATH}...`);
  const db = await lancedb.connect(DB_PATH);

  // 4. Generate embeddings sequentially (to avoid OOM)
  logInfo(`Generating embeddings for ${tests.length} entries (sequential)...`);
  const records: VectorRecord[] = [];

  for (let i = 0; i < tests.length; i++) {
    const test = tests[i];
    const textToEmbed = serializeTestForEmbedding(test);

    const output = await embedder(textToEmbed, {
      pooling: "mean",
      normalize: true,
    });
    const vector = Array.from(output.data) as number[];

    records.push({
      id: test.ab_test_id,
      vector,
      name: test.name,
      description: test.description || "",
      enriched_description: test.enriched_description || "",
      start_date: test.start_date,
      end_date: test.end_date,
      conclusion: test.conclusion ?? "",
      result_label: test.result_label ?? "",
      metrics_values: JSON.stringify(test.metrics_values),
      metrics_p_values: JSON.stringify(test.metrics_p_values),
    });

    if ((i + 1) % 50 === 0 || i === tests.length - 1) {
      logInfo(`  Processed ${i + 1}/${tests.length} entries`);
    }
  }

  // 5. Save to LanceDB
  logInfo(`Saving ${records.length} records to table "${TABLE_NAME}"...`);
  const table = await db.createTable(
    TABLE_NAME,
    records as unknown as Record<string, unknown>[],
    { mode: "overwrite" },
  );
  logInfo(`Table created. Row count: ${await table.countRows()}`);

  // 6. Test search
  logInfo("Running test search: «изменение цвета кнопки»...");
  const queryText = "изменение цвета кнопки";
  const queryOutput = await embedder(queryText, {
    pooling: "mean",
    normalize: true,
  });
  const queryVector = Array.from(queryOutput.data) as number[];

  const rows = await table.search(queryVector).limit(3).toArray();

  logInfo(`Top-3 results for "${queryText}":`);
  for (const row of rows) {
    console.log(
      `  _distance=${row._distance.toFixed(4)}  id=${row.id}  name="${row.name}"`,
    );
  }

  const elapsed = Math.round(performance.now() - globalStart);
  logInfo(`Done in ${(elapsed / 1000).toFixed(1)}s`);
}

main().catch((err) => {
  logError(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
