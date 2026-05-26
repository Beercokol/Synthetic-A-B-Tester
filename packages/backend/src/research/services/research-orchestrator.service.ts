import { Injectable, Logger } from '@nestjs/common';
import { ConfluenceMcpService } from './confluence-mcp.service';
import { TestKnowledgeBaseService } from './test-knowledge-base.service';
import { LlmService } from './llm.service';
import type { OrchestratorResponse } from '../../common/types';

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
    this.logger.log('Step 1: Fetching Confluence page text...');
    const pageText = await this.confluenceMcp.fetchPageText(confluenceUrl);

    // Шаг 2: Классификация документа
    this.logger.log('Step 2: Classifying document via LLM...');
    const isBft = await this.llm.verifyDocument(pageText);

    if (!isBft) {
      this.logger.warn('Document rejected — not a БФТ');
      return {
        accepted: false,
        reason:
          'Документ не является БФТ (Бизнес-функциональными требованиями). Пайплайн остановлен.',
      };
    }

    // Шаг 3: Поиск похожих тестов
    this.logger.log('Step 3: Searching for similar tests in knowledge base...');
    const similarTests = this.knowledgeBase.findSimilarTests(pageText, 5);

    // Шаг 4: Собираем дополнительный контекст из Confluence
    let additionalContext: string[] = [];
    if (similarTests.length > 0) {
      this.logger.log(
        `Step 4: Fetching additional context for ${similarTests.length} tests...`,
      );
      const testIds = similarTests
        .filter((t) => t.confluenceUrl)
        .map((t) => t.id);
      additionalContext = await this.confluenceMcp.fetchAdditionalContext(
        testIds,
      );
    } else {
      this.logger.log('Step 4: No similar tests found — skipping context fetch');
    }

    // Шаг 5: Формируем общий контекст для LLM
    this.logger.log('Step 5: Synthesizing research result via LLM...');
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
    similarTests: Array<{ id: string; title: string; description: string; tags: string[] }>,
    additionalContext: string[],
    metrics?: string[],
  ): string {
    const parts: string[] = [];

    parts.push('=== ИСХОДНЫЙ ДОКУМЕНТ (БФТ) ===');
    parts.push(pageText);

    if (similarTests.length > 0) {
      parts.push('\n=== ПОХОЖИЕ ТЕСТЫ ИЗ БАЗЫ ЗНАНИЙ ===');
      for (const test of similarTests) {
        parts.push(`\n--- Тест: ${test.title} (ID: ${test.id}) ---`);
        parts.push(`Описание: ${test.description}`);
        parts.push(`Теги: ${test.tags.join(', ')}`);
      }
    }

    if (additionalContext.length > 0) {
      parts.push('\n=== ДОПОЛНИТЕЛЬНЫЙ КОНТЕКСТ ИЗ CONFLUENCE ===');
      additionalContext.forEach((ctx, i) => {
        parts.push(`\n--- Контекст ${i + 1} ---`);
        parts.push(ctx);
      });
    }

    if (metrics && metrics.length > 0) {
      parts.push('\n=== ЦЕЛЕВЫЕ МЕТРИКИ ===');
      parts.push(metrics.join(', '));
    }

    return parts.join('\n');
  }
}
