import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { readFileSync } from "fs";
import { resolve } from "path";
import type { TestKnowledgeEntry } from "../../common/types";

/**
 * Сервис для поиска похожих тестов в локальной базе знаний (JSON-файл).
 * Файл загружается в память при старте приложения и кэшируется.
 *
 * TODO: Для продакшена заменить keyword-поиск на векторный:
 *   - faiss-node / hnswlib-node для ANN-поиска
 *   - или внешний сервис эмбеддингов (OpenAI embeddings + pgvector)
 *   - или Qdrant / Weaviate как отдельный векторный стор
 */
@Injectable()
export class TestKnowledgeBaseService implements OnModuleInit {
  private readonly logger = new Logger(TestKnowledgeBaseService.name);
  private knowledgeBase: TestKnowledgeEntry[] = [];

  constructor(private readonly configService: ConfigService) {}

  /** Загрузка JSON в память при старте приложения */
  onModuleInit(): void {
    // TODO: Добавь TEST_KB_PATH в .env (абсолютный или относительный путь к JSON базе тестов)
    const kbPath = this.configService.get<string>(
      "TEST_KB_PATH",
      "./data/tests-kb.json",
    );
    const absolutePath = resolve(kbPath);

    this.logger.log(`Loading test knowledge base from: ${absolutePath}`);

    try {
      const raw = readFileSync(absolutePath, "utf-8");
      this.knowledgeBase = JSON.parse(raw) as TestKnowledgeEntry[];
      this.logger.log(
        `Loaded ${this.knowledgeBase.length} test entries into memory`,
      );
    } catch (error) {
      this.logger.error(`Failed to load knowledge base from ${absolutePath}`);
      // Не падаем при старте — пайплайн вернёт ошибку при вызове findSimilarTests
      this.knowledgeBase = [];
    }
  }

  /**
   * Поиск похожих тестов по описанию документа.
   * Текущая реализация: простой keyword-based поиск.
   *
   * TODO: Заменить на векторный поиск:
   *   1. Предварительно рассчитать эмбеддинги для всех записей в KB
   *   2. Вычислить эмбеддинг для documentSummary
   *   3. Найти top-k ближайших соседей через косинусное сходство
   *
   * @param documentSummary — текст описания документа
   * @param topK — количество возвращаемых результатов
   */
  findSimilarTests(documentSummary: string, topK = 5): TestKnowledgeEntry[] {
    if (!this.knowledgeBase.length) {
      this.logger.warn("Knowledge base is empty — cannot find similar tests");
      return [];
    }

    const tokens = this.tokenize(documentSummary);

    const scored = this.knowledgeBase.map((entry) => {
      const entryTokens = this.tokenize(
        `${entry.title} ${entry.description} ${entry.tags.join(" ")}`,
      );
      const score = this.jaccardSimilarity(tokens, entryTokens);
      return { entry, score };
    });

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
      .map((s) => s.entry);
  }

  // ─── Private helpers ────────────────────────────────────

  private tokenize(text: string): Set<string> {
    return new Set(
      text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .split(/\s+/)
        .filter((t) => t.length > 2),
    );
  }

  private jaccardSimilarity(a: Set<string>, b: Set<string>): number {
    if (a.size === 0 && b.size === 0) return 0;
    const intersection = [...a].filter((x) => b.has(x)).length;
    const union = new Set([...a, ...b]).size;
    return union === 0 ? 0 : intersection / union;
  }
}
