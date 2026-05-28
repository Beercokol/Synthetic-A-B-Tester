import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { resolve } from "path";
import * as lancedb from "@lancedb/lancedb";
import type { Table } from "@lancedb/lancedb";
import type { TestKnowledgeEntry } from "../../common/types";

const MODEL_NAME = "Xenova/paraphrase-multilingual-MiniLM-L12-v2";
const TABLE_NAME = "ab_tests";

/** Результат семантического поиска с расстоянием */
export interface SimilarTestResult extends TestKnowledgeEntry {
  _distance: number;
}

/** Тип функции-эмбеддера (feature-extraction pipeline) */
type EmbedderFn = (
  text: string,
  options: { pooling: "mean"; normalize: boolean },
) => Promise<{ data: Float32Array; dims: number[] }>;

/**
 * Сервис семантического поиска похожих A/B-тестов
 * на основе локальной векторной БД (LanceDB) и локальных эмбеддингов (@xenova/transformers).
 *
 * Модель загружается лениво при первом поисковом запросе,
 * чтобы не блокировать старт приложения.
 */
@Injectable()
export class VectorKnowledgeBaseService implements OnModuleInit {
  private readonly logger = new Logger(VectorKnowledgeBaseService.name);

  private db: lancedb.Connection | null = null;
  private table: Table | null = null;
  private embedder: EmbedderFn | null = null;

  /** Promise, который резолвится когда инициализация завершена */
  private initPromise: Promise<void> | null = null;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit(): Promise<void> {
    this.initPromise = this.initialize();
    // Не await — позволяем приложению стартовать пока модель загружается
    this.initPromise.catch((err) => {
      this.logger.error(
        `Initialization failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
  }

  /** Подключение к LanceDB и загрузка модели эмбеддингов */
  private async initialize(): Promise<void> {
    const dbPath = this.configService.get<string>(
      "VECTOR_DB_PATH",
      "./data/vector-db",
    );
    const absolutePath = resolve(dbPath);

    // 1. Connect to LanceDB
    this.logger.log(`Connecting to vector DB at: ${absolutePath}`);
    this.db = await lancedb.connect(absolutePath);

    const tableNames = await this.db.tableNames();
    if (!tableNames.includes(TABLE_NAME)) {
      this.logger.warn(
        `Table "${TABLE_NAME}" not found in vector DB. Run "pnpm build-vector-db" first.`,
      );
      return;
    }

    this.table = await this.db.openTable(TABLE_NAME);
    const rowCount = await this.table.countRows();
    this.logger.log(`Opened table "${TABLE_NAME}" with ${rowCount} rows`);

    // 2. Load embedding model (lazy, but start early)
    this.logger.log(`Loading embedding model: ${MODEL_NAME}...`);
    const { pipeline } = await import("@xenova/transformers");
    const rawPipeline = await pipeline("feature-extraction", MODEL_NAME);
    this.embedder = rawPipeline as unknown as EmbedderFn;
    this.logger.log("Embedding model loaded successfully");
  }

  /** Дождаться завершения инициализации */
  private async ensureReady(): Promise<void> {
    if (this.initPromise) {
      await this.initPromise;
    }
    if (!this.table || !this.embedder) {
      throw new Error(
        "Vector KB not ready. Ensure the vector DB is built (pnpm build-vector-db) and the model is loaded.",
      );
    }
  }

  /**
   * Семантический поиск похожих A/B-тестов по текстовому запросу.
   *
   * @param query — текст для поиска (описание БФТ, тестовая фраза и т.д.)
   * @param topK — количество возвращаемых результатов
   * @returns массив результатов, отсортированных по убыванию сходства
   */
  async findSimilarTests(
    query: string,
    topK = 5,
  ): Promise<SimilarTestResult[]> {
    await this.ensureReady();

    if (!this.table || !this.embedder) {
      this.logger.warn("Vector KB not initialized — returning empty results");
      return [];
    }

    // Vectorize the query
    const output = await this.embedder(query, {
      pooling: "mean",
      normalize: true,
    });
    const queryVector = Array.from(output.data) as number[];

    // Search in LanceDB
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows: Record<string, any>[] = await this.table
      .search(queryVector)
      .limit(topK)
      .toArray();

    // Map to SimilarTestResult
    return rows.map((row) => {
      return {
        ab_test_id: row.id as number,
        name: row.name as string,
        description: row.description as string,
        start_date: row.start_date as string,
        end_date: row.end_date as string,
        conclusion: row.conclusion || null,
        result_label: row.result_label || null,
        metrics_values: JSON.parse(row.metrics_values as string),
        metrics_p_values: JSON.parse(row.metrics_p_values as string),
        _distance: row._distance as number,
      } as SimilarTestResult;
    });
  }
}
