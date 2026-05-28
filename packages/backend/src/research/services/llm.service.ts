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

Критерии отнесения к классу (основаны на исторических данных A/B-тестов):

XS — ожидаемый эффект ≈ 0% или отрицательный.
Правила:
  - Добавление нового UI-элемента на любой экран без изменения логики или контента не даёт эффекта (слайдер на главном экране → 0%, нестатзначимо).
  - Информационная фича, которая только показывает данные, но не побуждает к действию, может дать отрицательный эффект (детальная статистика ошибок → -1.3% ARPU).
  - Косметические изменения (цвет, шрифт, копирайт, перестановка элементов) без изменения пользовательского сценария.
  - Изменение второстепенного элемента, который видит малая доля пользователей.
  - Ожидаемый ARPU-эффект: около 0% или отрицательный.

S — небольшой положительный эффект, часто нестатзначимый.
Правила:
  - Оптимизация отображения существующего контента (сокращение текста, компактный вид) в корзине/каталоге даёт слабый эффект, обычно нестатзначимый (сокращённое отображение бандла в корзине → +0.2% ARPU, нестатзначимо).
  - Онбординг нового сегмента пользователей даёт небольшой рост ARPU и улучшает прокси-метрики (сбор email, роли), но основной эффект ограничен (онбординг родителя на входе → +0.4% ARPU по app, рост сбора email/ролей).
  - Небольшое улучшение существующего флоу (сокращение шагов, упрощение формы) на второстепенном экране.
  - Затрагивает ограниченный сегмент пользователей или экран с низким трафиком.
  - Ожидаемый ARPU-эффект: до ~0.5%.

M — заметный эффект, статзначимый.
Правила:
  - Social proof (отзывы, рейтинги, рекомендации) на ключевом экране увеличивает доверие и конверсию (social proof в родительском разделе → +0.8% по всем, +1.2% по app).
  - Промо-баннер с релевантным предложением на видном месте подталкивает к целевому действию (промо-баннер репетиторов → +1.2% ARPU по всем).
  - Триггерное сообщение в момент отказа от оплаты (пуш при пейволе) возвращает часть пользователей в воронку (триггерный пуш при пейволе → +1.4% ARPU).
  - Добавление мотивации/стимула на ключевом экране, но без фундаментального изменения сценария.
  - Изменение затрагивает экран с высоким трафиком.
  - Ожидаемый ARPU-эффект: 0.8%–1.5%.

L — сильный эффект.
Правила:
  - Геймификация с чёткой задачей и наградой усиливает вовлечённость и ведёт к монетизации (квест «попробовать N предметов» → +2% ARPU по app).
  - Новый режим использования продукта (ускорение, интенсификация) кардинально меняет опыт для активных пользователей (турборежим → +3% ARPU по app).
  - Существенное изменение мотивации пользователя, влияющее на решение о покупке/подписке.
  - Затрагивает большую долю активных пользователей.
  - Ожидаемый ARPU-эффект: 2%–3%.

XL — очень сильный эффект, редкий большой выигрыш.
Правила:
  - Полный редизайн экрана оплаты/пейвола — прямое воздействие на платёжную воронку — даёт максимальный эффект (редизайн пейвола в карточках → +2.9% по всем, +4.2% по app).
  - Сильный конкурентный триггер (рейтинг, соревнование, статус) влияет на основную мотивацию большинства пользователей (пуш для топ-3 в марафоне → +5.3%).
  - Фундаментальное изменение платёжной воронки или ключевого конверсионного шага.
  - Кардинальный редизайн критического экрана с высоким трафиком.
  - Ожидаемый ARPU-эффект: >3%.

При оценке учитывай:
1. Какую долю пользователей затронет изменение?
2. Насколько изменение влияет на ключевой конверсионный шаг (оплата, подписка, вовлечённость)?
3. Изменяет ли логику/сценарий или только визуал?
4. На каком экране/в каком флоу происходит изменение (главный экран и пейвол = выше класс, второстепенный = ниже)?
5. Есть ли в правилах выше похожий паттерн из исторических тестов — используй его как ориентир.

Контекст:
---
${context}
---

Верни ТОЛЬКО валидный JSON (без markdown-блоков, без пояснений) следующей структуры:
{
  "class": { "title": "Класс масштаба", "value": "<один из: XS, S, M, L, XL>" },
  "percentClass": { "title": "% вероятности масштаба", "value": <число 0-100> },
  "descClass": { "title": "Объяснение", "value": "<подробное объяснение на русском языке, минимум 10 символов, со ссылкой на критерии и исторические аналоги>" },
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
