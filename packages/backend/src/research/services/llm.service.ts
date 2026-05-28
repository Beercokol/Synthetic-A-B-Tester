import {
  Injectable,
  Logger,
  UnprocessableEntityException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { HttpService } from "@nestjs/axios";
import { firstValueFrom } from "rxjs";
import { z } from "zod";
import { researchResultSchema } from "../schemas/research-result.schema";
import { SCALE_LABELS } from "../../common/types";

type LlmResearchResult = z.infer<typeof researchResultSchema>;

/**
 * Сервис для интеграции с LLM.
 * Содержит два метода:
 *   - verifyDocument — классификация (БФТ / не БФТ)
 *   - synthesizeResearch — генерация ResearchResult со strict structured output
 */
@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly httpService: HttpService,
  ) {
    // TODO: Добавь LLM_API_KEY в .env (API-ключ LLM-провайдера)
    this.apiKey = this.configService.get<string>("LLM_API_KEY", "");
    // TODO: Добавь LLM_BASE_URL в .env (например https://api.openai.com/v1)
    this.baseUrl = this.configService.get<string>(
      "LLM_BASE_URL",
      "https://api.openai.com/v1",
    );
    // TODO: Добавь LLM_MODEL в .env (например gpt-4o)
    this.model = this.configService.get<string>("LLM_MODEL", "gpt-4o");
  }

  /**
   * Проверить, является ли текст документа БФТ (Бизнес-функциональными требованиями).
   * Возвращает true если документ подходит для пайплайна.
   */
  async verifyDocument(text: string): Promise<boolean> {
    this.logger.log("Verifying document classification via LLM...");

    const prompt = `Ты — классификатор документов. Определи, является ли приведённый ниже текст БФТ (Бизнес-функциональными требованиями) — документом, описывающим требования к функциональности продукта/фичи.

Если текст содержит требования, спецификации, user stories, acceptance criteria, описание бизнес-логики — отвечай "YES".
Если это просто статья, новость, обсуждение, чат, технический лог, или документ другого типа — отвечай "NO".

Отвечай ТОЛЬКО одной буквой: YES или NO.

Текст документа:
---
${text.slice(0, 8000)}
---`;

    try {
      const response = await this.callLlm(prompt);
      const answer = response.trim().toUpperCase();
      this.logger.log(`Classification result: ${answer}`);
      return answer.startsWith("YES");
    } catch (error) {
      this.logger.error("LLM classification failed", error);
      throw new UnprocessableEntityException(
        "Не удалось классифицировать документ через LLM",
      );
    }
  }

  /**
   * Генерация финального ResearchResult на основе собранного контекста.
   * LLM обязана вернуть JSON строго по схеме ResearchResult.
   * Ответ валидируется через zod-схему.
   */
  async synthesizeResearch(context: string): Promise<LlmResearchResult> {
    this.logger.log("Synthesizing research result via LLM...");

    const scaleDescription = Object.entries(SCALE_LABELS)
      .map(([k, v]) => `- ${k}: ${v}`)
      .join("\n");

    const prompt = `Ты — аналитик A/B-тестирования. На основе предоставленного контекста ты должен оценить потенциальный масштаб эффекта предлагаемого изменения и вернуть результат СТРОГО в формате JSON.

Шкала классов:
${scaleDescription}

Контекст:
---
${context}
---

Верни ТОЛЬКО валидный JSON (без markdown-блоков, без пояснений) следующей структуры:
{
  "class": { "title": "Класс масштаба", "value": "<один из: XS, S, M, L, XL>" },
  "percentClass": { "title": "% вероятности масштаба", "value": <число 0-100> },
  "descClass": { "title": "Объяснение", "value": "<подробное объяснение на русском языке, минимум 10 символов>" },
  "metrics": ["<метрика 1>", "<метрика 2>"]
}`;

    try {
      const rawResponse = await this.callLlm(prompt);
      this.logger.debug(`LLM raw response: ${rawResponse.slice(0, 300)}...`);

      // Убираем возможные markdown-обёртки
      let jsonStr = rawResponse.trim();
      const codeBlockMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (codeBlockMatch) {
        jsonStr = codeBlockMatch[1].trim();
      }

      const parsed = JSON.parse(jsonStr);
      const validated = researchResultSchema.parse(parsed);

      this.logger.log(
        `Research synthesized: class=${validated.class.value}, percent=${validated.percentClass.value}%`,
      );

      return validated;
    } catch (error) {
      this.logger.error("LLM synthesis or validation failed", error);

      if (error instanceof SyntaxError) {
        throw new UnprocessableEntityException(
          "LLM вернула невалидный JSON. Попробуйте повторить запрос.",
        );
      }

      throw new UnprocessableEntityException(
        "Не удалось сгенерировать результат через LLM. Ответ не прошёл валидацию схемы.",
      );
    }
  }

  // ─── Private helpers ────────────────────────────────────

  private async callLlm(prompt: string): Promise<string> {
    const { data } = await firstValueFrom(
      this.httpService.post<{
        choices?: Array<{ message?: { content?: string } }>;
      }>(
        `${this.baseUrl}/chat/completions`,
        {
          model: this.model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.3,
        },
        {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`,
          },
        },
      ),
    );

    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("LLM returned empty response");
    }
    return content;
  }
}
