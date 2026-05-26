import { Injectable, Logger } from "@nestjs/common";
import { ConfluenceMcpService } from "./confluence-mcp.service";
import { TestKnowledgeBaseService } from "./test-knowledge-base.service";
import { LlmService } from "./llm.service";
import type {
  OrchestratorResponse,
  TestKnowledgeEntry,
} from "../../common/types";

/**
 * Главный фасад пайплайна RAG.
 * Оркестрирует вызовы: MCP → LLM-классификация → KB-поиск → MCP-контекст → LLM-генерация
 */
@Injectable()
export class ResearchOrchestratorService {
  private readonly logger = new Logger(ResearchOrchestratorService.name);

  constructor(
    private readonly confluenceMcp: ConfluenceMcpService,
    private readonly knowledgeBase: TestKnowledgeBaseService,
    private readonly llm: LlmService,
  ) {}

  /**
   * Основной пайплайн:
   * 1. Получить текст страницы из Confluence через MCP
   * 2. Классифицировать документ (БФТ / не БФТ) через LLM
   * 3. Если не БФТ — вернуть отказ
   * 4. Найти похожие тесты в локальной базе
   * 5. Собрать дополнительный контекст из Confluence по найденным тестам
   * 6. Отправить весь контекст в LLM для генерации ResearchResult
   */
  async conductResearch(
    confluenceUrl: string,
    metrics?: string[],
  ): Promise<OrchestratorResponse> {
    // Шаг 1: Получаем текст страницы
    this.logger.log("Step 1: Fetching Confluence page text...");
    const pageText = await this.confluenceMcp.fetchPageText(confluenceUrl);

    // Шаг 2: Классификация документа
    this.logger.log("Step 2: Classifying document via LLM...");
    const isBft = await this.llm.verifyDocument(pageText);

    if (!isBft) {
      this.logger.warn("Document rejected — not a БФТ");
      return {
        accepted: false,
        reason:
          "Документ не является БФТ (Бизнес-функциональными требованиями). Пайплайн остановлен.",
      };
    }

    // Шаг 3: Поиск похожих тестов
    this.logger.log("Step 3: Searching for similar tests in knowledge base...");
    const similarTests = this.knowledgeBase.findSimilarTests(pageText, 5);
    console.log('similarTests = ', similarTests)
    // Шаг 4: Собираем дополнительный контекст из Confluence
    let additionalContext: string[] = [];
    if (similarTests.length > 0) {
      this.logger.log(
        `Step 4: Found ${similarTests.length} similar tests for context`,
      );
      // TODO: При необходимости подтянуть доп. контекст по ab_test_id
    } else {
      this.logger.log(
        "Step 4: No similar tests found — skipping context fetch",
      );
    }

    // Шаг 5: Формируем общий контекст для LLM
    this.logger.log("Step 5: Synthesizing research result via LLM...");
    const fullContext = this.buildFullContext(
      pageText,
      similarTests,
      additionalContext,
      metrics,
    );

    // Шаг 6: Генерация результата
    const result = await this.llm.synthesizeResearch(fullContext);

    this.logger.log(
      `Pipeline complete: class=${result.class.value}, percent=${result.percentClass.value}%`,
    );

    return {
      accepted: true,
      data: result,
    };
  }

  private buildFullContext(
    pageText: string,
    similarTests: TestKnowledgeEntry[],
    additionalContext: string[],
    metrics?: string[],
  ): string {
    const parts: string[] = [];

    parts.push("=== ИСХОДНЫЙ ДОКУМЕНТ (БФТ) ===");
    parts.push(pageText);

    if (similarTests.length > 0) {
      parts.push("\n=== ПОХОЖИЕ ТЕСТЫ ИЗ БАЗЫ ЗНАНИЙ ===");
      for (const test of similarTests) {
        parts.push(`\n--- Тест #${test.ab_test_id} ---`);
        parts.push(`Период: ${test.start_date} — ${test.end_date}`);
        parts.push(`Описание: ${test.description}`);
        if (test.conclusion) parts.push(`Заключение: ${test.conclusion}`);
        if (test.result_label) parts.push(`Результат: ${test.result_label}`);

        const nonNullMetrics = Object.entries(test.metrics_values).filter(
          ([, v]) => v !== null,
        );
        if (nonNullMetrics.length > 0) {
          parts.push("Метрики (значения):");
          for (const [key, value] of nonNullMetrics) {
            parts.push(`  ${key}: ${value}`);
          }
        }

        const significantPvals = Object.entries(test.metrics_p_values).filter(
          ([, v]) => v !== null && v <= 0.05,
        );
        if (significantPvals.length > 0) {
          parts.push("Значимые p-values (≤0.05):");
          for (const [key, value] of significantPvals) {
            parts.push(`  ${key}: ${value}`);
          }
        }
      }
    }

    if (additionalContext.length > 0) {
      parts.push("\n=== ДОПОЛНИТЕЛЬНЫЙ КОНТЕКСТ ИЗ CONFLUENCE ===");
      additionalContext.forEach((ctx, i) => {
        parts.push(`\n--- Контекст ${i + 1} ---`);
        parts.push(ctx);
      });
    }

    if (metrics && metrics.length > 0) {
      parts.push("\n=== ЦЕЛЕВЫЕ МЕТРИКИ ===");
      parts.push(metrics.join(", "));
    }

    return parts.join("\n");
  }
}
