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
  ErrorCode,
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
        this.logger.error("Pipeline failed (unhandled)", err);
        event$.next({
          type: "error",
          message:
            err instanceof Error ? err.message : "Неизвестная ошибка пайплайна",
          code: "UNKNOWN",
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
    try {
      const pageText = await this.confluenceMcp.fetchPageText(confluenceUrl);
      this.completeStage(event$, "fetch_page");

      await this.runPipelineWithPage(pageText, metrics, additionalInfo, event$);
    } catch (err) {
      this.emitError(event$, "fetch_page", err, {
        CONFLUENCE: [
          "Не удалось загрузить страницу Confluence. Проверьте URL и доступность страницы.",
          "MCP-сервер Confluence недоступен или не запущен.",
        ] as [string, string],
      });
    }
  }

  private async runPipelineWithPage(
    pageText: string,
    metrics: string[] | undefined,
    additionalInfo: string | undefined,
    event$: Subject<ResearchSSEEvent>,
  ): Promise<void> {
    // Шаг 2: Классификация документа
    this.emitStage(event$, "classify");
    this.logger.log("Step 2: Classifying document via LLM...");
    let isBft: boolean;
    try {
      isBft = await this.llm.verifyDocument(pageText);
    } catch (err) {
      this.emitError(event$, "classify", err, {
        TIMEOUT:
          "LLM не ответила за отведённое время при классификации документа. Попробуйте повторить запрос позже.",
        NETWORK:
          "Не удалось подключиться к LLM-сервису при классификации. Проверьте подключение к интернету и настройки LLM.",
        LLM_API:
          "LLM-сервис вернул ошибку при классификации документа. Проверьте API-ключ и лимиты.",
        LLM_EMPTY: "LLM вернула пустой ответ при классификации документа.",
      });
      return;
    }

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
    let similarTests: TestKnowledgeEntry[];
    try {
      similarTests = await this.knowledgeBase.findSimilarTests(pageText, 5);
    } catch (err) {
      this.emitError(event$, "search_similar", err, {
        VECTOR_DB:
          "Ошибка при поиске в векторной базе знаний. Убедитесь, что база данных инициализирована (pnpm build-vector-db).",
      });
      return;
    }
    this.completeStage(
      event$,
      "search_similar",
      `Найдено ${similarTests.length} похожих тестов`,
    );

    // Шаг 4: Собираем дополнительный контекст из Confluence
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

    // Шаг 5: Формируем контекст для LLM
    this.emitStage(event$, "synthesize");
    this.logger.log("Step 5: Synthesizing research result via LLM...");
    const documentContext = this.buildDocumentContext(
      pageText,
      metrics,
      additionalInfo,
    );
    const similarTestsCtx = this.buildSimilarTestsContext(similarTests);

    // Шаг 6: Генерация результата
    let llmResult: {
      class: ResearchResult["class"];
      percentClass: ResearchResult["percentClass"];
      descClass: ResearchResult["descClass"];
      metrics: ResearchResult["metrics"];
      arpuAllUsers: ResearchResult["arpuAllUsers"];
      arpuAppUsers: ResearchResult["arpuAppUsers"];
    };
    try {
      llmResult = await this.llm.synthesizeResearch(
        documentContext,
        similarTestsCtx,
      );
    } catch (err) {
      this.emitError(event$, "synthesize", err, {
        TIMEOUT:
          "LLM не ответила за отведённое время при генерации результата. Попробуйте повторить запрос позже.",
        NETWORK:
          "Не удалось подключиться к LLM-сервису при генерации результата. Проверьте подключение к интернету и настройки LLM.",
        LLM_API:
          "LLM-сервис вернул ошибку при генерации результата. Проверьте API-ключ и лимиты.",
        LLM_EMPTY: "LLM вернула пустой ответ при генерации результата.",
        LLM_VALIDATION:
          "LLM вернула ответ, который не прошёл валидацию. Попробуйте повторить запрос — иногда LLM возвращает некорректный формат.",
      });
      return;
    }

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

  /**
   * Отправить SSE-событие ошибки с классификацией.
   *
   * @param stage — стадия, на которой произошла ошибка
   * @param err  — перехваченное исключение
   * @param messages — маппинг ErrorCode → пользовательское сообщение.
   *                   Значение может быть строкой или кортежем [message, subCode].
   *                   Если ни один код не подходит, используется UNKNOWN.
   */
  private emitError(
    event$: Subject<ResearchSSEEvent>,
    stage: PipelineStageId,
    err: unknown,
    messages: Partial<Record<ErrorCode, string | [string, string]>>,
  ): void {
    const code = this.classifyError(err);
    const entry = messages[code];

    let message: string;
    let details: string | undefined;

    if (entry) {
      if (Array.isArray(entry)) {
        message = entry[0];
        details = entry[1];
      } else {
        message = entry;
      }
    } else {
      // Fallback для кодов без явного сообщения
      message =
        err instanceof Error ? err.message : "Неизвестная ошибка пайплайна";
    }

    // Дополняем details оригинальным сообщением об ошибке
    const errMessage = err instanceof Error ? err.message : String(err);
    details = details
      ? `${details}\nТехническая информация: ${errMessage}`
      : errMessage;

    this.logger.error(
      `Pipeline error at stage "${stage}" [${code}]: ${errMessage}`,
      err instanceof Error ? err.stack : undefined,
    );

    this.completeStage(event$, stage);
    event$.next({ type: "error", message, stage, code, details });
    event$.complete();
  }

  /** Классифицировать ошибку по типу */
  private classifyError(err: unknown): ErrorCode {
    if (!err || !(err instanceof Error)) return "UNKNOWN";

    const msg = err.message.toLowerCase();

    // Timeout
    if (
      msg.includes("timeout") ||
      msg.includes("etimedout") ||
      msg.includes("econnrefused") ||
      msg.includes("timed out") ||
      msg.includes("request timeout")
    ) {
      return "TIMEOUT";
    }

    // Network / connection
    if (
      msg.includes("econnreset") ||
      msg.includes("enotfound") ||
      msg.includes("network") ||
      msg.includes("fetch failed") ||
      msg.includes("socket hang up") ||
      msg.includes("epipe")
    ) {
      return "NETWORK";
    }

    // LLM validation (zod / JSON parse)
    if (
      msg.includes("validation") ||
      msg.includes("zod") ||
      msg.includes("json") ||
      msg.includes("parse") ||
      msg.includes("schema")
    ) {
      return "LLM_VALIDATION";
    }

    // LLM empty response
    if (msg.includes("empty response") || msg.includes("no content")) {
      return "LLM_EMPTY";
    }

    // LLM API errors (4xx/5xx, rate limit, auth)
    if (
      msg.includes("401") ||
      msg.includes("403") ||
      msg.includes("429") ||
      msg.includes("500") ||
      msg.includes("502") ||
      msg.includes("503") ||
      msg.includes("rate limit") ||
      msg.includes("quota") ||
      msg.includes("api key")
    ) {
      return "LLM_API";
    }

    // Confluence / MCP
    if (
      msg.includes("mcp") ||
      msg.includes("confluence") ||
      msg.includes("page")
    ) {
      return "CONFLUENCE";
    }

    // Vector DB
    if (
      msg.includes("vector") ||
      msg.includes("lancedb") ||
      msg.includes("embedding") ||
      msg.includes("table")
    ) {
      return "VECTOR_DB";
    }

    return "UNKNOWN";
  }

  private buildDocumentContext(
    pageText: string,
    metrics?: string[],
    additionalInfo?: string,
  ): string {
    const parts: string[] = [];

    parts.push("=== ИСХОДНЫЙ ДОКУМЕНТ (БФТ) ===");
    parts.push(pageText);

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

  private buildSimilarTestsContext(similarTests: TestKnowledgeEntry[]): string {
    if (similarTests.length === 0) {
      return "Похожих тестов не найдено.";
    }

    const parts: string[] = [];
    parts.push(`Найдено ${similarTests.length} похожих тестов:`);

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

    return parts.join("\n");
  }
}
