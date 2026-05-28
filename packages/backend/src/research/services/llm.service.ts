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
  async synthesizeResearch(
    documentContext: string,
    similarTestsContext: string,
  ): Promise<LlmResearchResult> {
    this.logger.log("Synthesizing research result via LLM...");

    const scaleDescription = Object.entries(SCALE_LABELS)
      .map(([k, v]) => `- ${k}: ${v}`)
      .join("\n");

    const prompt = `Ты — аналитик A/B-тестирования. На основе предоставленного контекста ты должен оценить потенциальный масштаб эффекта предлагаемой фичи и вернуть результат СТРОГО в формате JSON.

🧠 Цель:
Оценить масштаб фичи (SCALE) по шкале:
${scaleDescription}

📋 Критерии оценки масштаба фичи (SCALE):
| Категория | Описание | Вес (1–5) |
|---|---|---|
| Влияние на конверсию | На сколько фича влияет на конверсию в платные подписки, покупки, активность | 5 |
| Охват аудитории | Сколько пользователей затрагивает фича | 4 |
| Длительность эффекта | Насколько долгосрочное влияние фичи | 3 |
| Вовлеченность | Сколько пользователей взаимодействует с фичей | 3 |
| Влияние на LTV | Как фича влияет на долгосрочную ценность пользователя | 4 |
| Сложность реализации | На сколько сложно реализовать фичу | 2 |
| Влияние на UX | Как фича влияет на удобство использования | 3 |
| Гибкость и масштабируемость | Возможность расширения и адаптации под другие продукты | 3 |
| Влияние на репутацию продукта | Как фича влияет на восприятие бренда | 2 |
| Время жизни фичи | Сколько времени фича будет актуальна | 2 |
| Влияние на рост | Как фича способствует росту пользователей | 3 |
| Влияние на удержание | Как фича влияет на удержание пользователей | 3 |
| Влияние на вовлеченность | Как фича влияет на активность пользователей | 3 |
| Влияние на доход | Как фича влияет на выручку | 5 |
| Влияние на лояльность | Как фича влияет на лояльность пользователей | 2 |

🧪 Шаги оценки масштаба фичи:
1. Анализ входной информации: определить, есть ли в описании: цель фичи, целевая аудитория, ожидаемый эффект, метрики, сложность реализации, сравнение с уже реализованными фичами.
2. Оценка по критериям (1–5): для каждого критерия оценить, насколько он реализован в фиче.
3. Расчёт итоговой оценки масштаба: Итоговая оценка = сумма оценок по всем критериям (каждый критерий оценивается от 1 до 5, вес критерия учитывается при выставлении оценки — чем выше вес, тем важнее критерий). Максимально 75 баллов (15 критериев × 5).
4. Интервалы:
   XS — 0–15
   S — 16–30
   M — 31–50
   L — 51–65
   XL — 66–75
5. Определение вероятности совпадения с реальным масштабом:
   - Если есть похожие фичи в базе → +20%
   - Четко описаны метрики и целевая аудитория → +15%
   - Есть АБ-тесты или данные о реальном эффекте → +10%
   - Итоговая вероятность = 50% + (баллы за чёткость описания / 100) × 50%

Дополнительные правила отнесения к классу (основаны на исторических данных A/B-тестов):

XS — ожидаемый эффект ≈ 0% или отрицательный:
  - Добавление нового UI-элемента без изменения логики или контента.
  - Информационная фича, которая только показывает данные, но не побуждает к действию.
  - Косметические изменения (цвет, шрифт, копирайт, перестановка элементов) без изменения сценария.
  - Изменение второстепенного элемента, который видит малая доля пользователей.

S — небольшой положительный эффект, часто нестатзначимый:
  - Оптимизация отображения существующего контента (сокращение текста, компактный вид) даёт слабый эффект.
  - Онбординг нового сегмента пользователей даёт небольшой рост ARPU.
  - Небольшое улучшение существующего флоу на второстепенном экране.
  - Затрагивает ограниченный сегмент или экран с низким трафиком.
  - Ожидаемый ARPU-эффект: до ~0.5%.

M — заметный эффект, статзначимый:
  - Social proof на ключевом экране увеличивает доверие и конверсию.
  - Промо-баннер с релевантным предложением на видном месте.
  - Триггерное сообщение в момент отказа от оплаты.
  - Добавление мотивации/стимула на ключевом экране без фундаментального изменения сценария.
  - Ожидаемый ARPU-эффект: 0.8%–1.5%.

L — сильный эффект:
  - Геймификация с чёткой задачей и наградой.
  - Новый режим использования продукта, кардинально меняющий опыт.
  - Существенное изменение мотивации пользователя, влияющее на решение о покупке/подписке.
  - Ожидаемый ARPU-эффект: 2%–3%.

XL — очень сильный эффект, редкий большой выигрыш:
  - Полный редизайн экрана оплаты/пейвола — прямое воздействие на платёжную воронку.
  - Сильный конкурентный триггер (рейтинг, соревнование, статус).
  - Фундаментальное изменение платёжной воронки или ключевого конверсионного шага.
  - Ожидаемый ARPU-эффект: >3%.

Документ (БФТ):
---
${documentContext}
---

// Похожие тесты из базы знаний (используй для корректировки вероятности совпадения с реальным масштабом и сверки с историческими аналогами — НЕ подменяй ими оценку критериев по документу):
// ---
// ${similarTestsContext}
---

Верни ТОЛЬКО валидный JSON (без markdown-блоков, без пояснений) следующей структуры:
{
  "class": { "title": "Класс масштаба", "value": "<один из: XS, S, M, L, XL>" },
  "percentClass": { "title": "Вероятность совпадения с реальным масштабом", "value": <число 0-100> },
  "descClass": { "title": "Обоснование", "value": "<детальное обоснование на русском языке, минимум 10 символов. Формат:\nВлияние на конверсию: X/5 — обоснование\nОхват аудитории: X/5 — обоснование\nДлительность эффекта: X/5 — обоснование\nВовлеченность: X/5 — обоснование\nВлияние на LTV: X/5 — обоснование\nСложность реализации: X/5 — обоснование\nВлияние на UX: X/5 — обоснование\nГибкость и масштабируемость: X/5 — обоснование\nВлияние на репутацию продукта: X/5 — обоснование\nВремя жизни фичи: X/5 — обоснование\nВлияние на рост: X/5 — обоснование\nВлияние на удержание: X/5 — обоснование\nВлияние на вовлеченность: X/5 — обоснование\nВлияние на доход: X/5 — обоснование\nВлияние на лояльность: X/5 — обоснование\nИтоговая оценка: N баллов → Класс" >
  },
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

  private async callLlm(prompt: string, retries = 3): Promise<string> {
    // Диагностика: логируем конфигурацию перед первым запросом
    this.logger.log(
      `LLM request: url=${this.baseUrl}/chat/completions model=${this.model} apiKey=${this.apiKey ? "***" + this.apiKey.slice(-4) : "(EMPTY)"} promptLen=${prompt.length}`,
    );

    if (!this.apiKey) {
      throw new Error(
        "LLM_API_KEY не задан. Установите переменную окружения LLM_API_KEY в .env",
      );
    }

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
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
              timeout: 120_000, // 2 минуты
            },
          ),
        );

        const content = data?.choices?.[0]?.message?.content;
        if (!content) {
          throw new Error("LLM returned empty response");
        }
        return content;
      } catch (error) {
        const isLastAttempt = attempt === retries;
        const errMsg = error instanceof Error ? error.message : String(error);

        if (errMsg.includes("timeout") || errMsg.includes("exceeded")) {
          this.logger.error(
            `LLM timeout on attempt ${attempt}/${retries}: url=${this.baseUrl}/chat/completions model=${this.model} — провайдер не ответил за 60с. Проверьте доступность прокси и корректность имени модели.`,
          );
        } else {
          this.logger.warn(
            `LLM call attempt ${attempt}/${retries} failed: ${errMsg}`,
          );
        }

        if (isLastAttempt) {
          throw error;
        }

        // Экспоненциальная задержка: 1s, 2s
        const delayMs = 1000 * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    // Недостижимо, но нужно для типизации
    throw new Error("LLM call failed after all retries");
  }
}
