import { Injectable, Logger } from "@nestjs/common";
import { ConfluenceMcpService } from "./confluence-mcp.service";
import { VectorKnowledgeBaseService } from "./vector-knowledge-base.service";
import { LlmService } from "./llm.service";
import type {
  OrchestratorResponse,
  ResearchResult,
  TestKnowledgeEntry,
  PipelineStageId,
  ResearchSSEEvent,
  UsedTestInfo,
} from "../../common/types";
import { Subject } from "rxjs";

/**
 * Главный фасад пайплайна RAG.
 * Оркестрирует вызовы: MCP → LLM-классификация → KB-поиск → MCP-контекст → LLM-генерация
 */
@Injectable()
export class ResearchOrchestratorService {
  private readonly logger = new Logger(ResearchOrchestratorService.name);

  constructor(
    private readonly confluenceMcp: ConfluenceMcpService,
    private readonly knowledgeBase: VectorKnowledgeBaseService,
    private readonly llm: LlmService,
  ) {}

  /**
   * Основной пайплайн — возвращает Observable с SSE-событиями прогресса.
   * По завершении отправляет result/rejected/error и завершает поток.
   */
  conductResearchStream(
    confluenceUrl: string,
    metrics?: string[],
    additionalInfo?: string,
  ): Subject<ResearchSSEEvent> {
    const event$ = new Subject<ResearchSSEEvent>();

    // Запускаем пайплайн асинхронно, отправляя события в subject
    this.runPipeline(confluenceUrl, metrics, event$, additionalInfo).catch(
      (err) => {
        this.logger.error("Pipeline failed", err);
        event$.next({
          type: "error",
          message:
            err instanceof Error ? err.message : "Неизвестная ошибка пайплайна",
        });
        event$.complete();
      },
    );

    return event$;
  }

  /**
   * Синхронный вариант для обратной совместимости (старый POST-эндпоинт).
   */
  async conductResearch(
    confluenceUrl: string,
    metrics?: string[],
    additionalInfo?: string,
  ): Promise<OrchestratorResponse> {
    const event$ = new Subject<ResearchSSEEvent>();

    const pipelinePromise = this.runPipeline(
      confluenceUrl,
      metrics,
      event$,
      additionalInfo,
    ).catch((err) => {
      this.logger.error("Pipeline failed", err);
      throw err;
    });

    // Собираем финальный результат из событий
    let result: OrchestratorResponse | null = null;
    event$.subscribe({
      next: (event) => {
        if (event.type === "rejected") {
          result = { accepted: false, reason: event.reason };
        } else if (event.type === "result") {
          result = { accepted: true, data: event.data };
        } else if (event.type === "error") {
          throw new Error(event.message);
        }
      },
    });

    await pipelinePromise;

    if (!result) {
      throw new Error("Pipeline completed without result");
    }
    return result;
  }

  private async runPipeline(
    confluenceUrl: string,
    metrics: string[] | undefined,
    event$: Subject<ResearchSSEEvent>,
    additionalInfo?: string,
  ): Promise<void> {
    // Шаг 1: Получаем текст страницы
    this.emitStage(event$, "fetch_page");
    this.logger.log("Step 1: Fetching Confluence page text...");
    const pageText = await this.confluenceMcp.fetchPageText(confluenceUrl);
    this.completeStage(event$, "fetch_page");

    // Шаг 2: Классификация документа
    this.emitStage(event$, "classify");
    this.logger.log("Step 2: Classifying document via LLM...");
    const isBft = await this.llm.verifyDocument(pageText);

    if (!isBft) {
      this.logger.warn("Document rejected — not a БФТ");
      this.completeStage(event$, "classify");
      event$.next({
        type: "rejected",
        reason:
          "Документ не является БФТ (Бизнес-функциональными требованиями). Пайплайн остановлен.",
      });
      event$.complete();
      return;
    }

    this.completeStage(event$, "classify");

    // Шаг 3: Поиск похожих тестов (векторный семантический поиск)
    this.emitStage(event$, "search_similar");
    this.logger.log("Step 3: Searching for similar tests via vector DB...");
    const similarTests = await this.knowledgeBase.findSimilarTests(pageText, 5);
    this.completeStage(
      event$,
      "search_similar",
      `Найдено ${similarTests.length} похожих тестов`,
    );

    // Шаг 4: Собираем дополнительный контекст из Confluence
    let additionalContext: string[] = [];
    this.emitStage(event$, "gather_context");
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
    this.completeStage(event$, "gather_context");

    // Шаг 5: Формируем общий контекст для LLM
    this.emitStage(event$, "synthesize");
    this.logger.log("Step 5: Synthesizing research result via LLM...");
    const fullContext = this.buildFullContext(
      pageText,
      similarTests,
      additionalContext,
      metrics,
      additionalInfo,
    );

    // Шаг 6: Генерация результата
    const llmResult = await this.llm.synthesizeResearch(fullContext);

    this.logger.log(
      `Pipeline complete: class=${llmResult.class.value}, percent=${llmResult.percentClass.value}%`,
    );

    this.completeStage(event$, "synthesize");

    // Формируем полный результат с информацией об отобранных тестах
    const usedTests: UsedTestInfo[] = similarTests.map((t) => ({
      ab_test_id: t.ab_test_id,
      name: t.name,
      description: t.description,
    }));
    const researchResult: ResearchResult = { ...llmResult, usedTests };

    event$.next({ type: "result", data: researchResult });
    event$.complete();
  }

  private emitStage(event$: Subject<ResearchSSEEvent>, stage: PipelineStageId) {
    event$.next({ type: "stage_started", stage });
  }

  private completeStage(
    event$: Subject<ResearchSSEEvent>,
    stage: PipelineStageId,
    detail?: string,
  ) {
    event$.next({ type: "stage_completed", stage, detail });
  }

  private buildFullContext(
    pageText: string,
    similarTests: TestKnowledgeEntry[],
    additionalContext: string[],
    metrics?: string[],
    additionalInfo?: string,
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

    if (additionalInfo) {
      parts.push("\n=== ДОПОЛНИТЕЛЬНАЯ ИНФОРМАЦИЯ ОТ ПОЛЬЗОВАТЕЛЯ ===");
      parts.push(additionalInfo);
    }

    if (metrics && metrics.length > 0) {
      parts.push("\n=== ЦЕЛЕВЫЕ МЕТРИКИ ===");
      parts.push(metrics.join(", "));
    }

    return parts.join("\n");
  }
}
