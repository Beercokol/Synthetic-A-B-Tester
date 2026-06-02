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

    const prompt = `Ты — сеньор-продакт-менеджер и аналитик edtech-приложения для детей и родителей. North Star — ARPU. Важны conversion, retention и вовлечённость в core-воронку (марафон/квесты/яйца/лидерборд). В продукте есть пуши, пейволы, платёжные экраны, геймификация, соц-пруф, онбординг, промо-баннеры.
На основе предоставленного контекста ты должен оценить потенциальный масштаб эффекта предлагаемой фичи и вернуть результат СТРОГО в формате JSON.

🧠 Цель:
Оценить масштаб фичи (SCALE) по шкале:
${scaleDescription}

📋 1) Нормализация (3–6 строк)
Что меняется?
Для кого (дети/родители/новые/платящие/неплатящие)?
Где (core-воронка / paywall / платёжка / корзина / родительский раздел / главный экран)?
Частота (разово/событийно/регулярно)?
Есть ли A/B и измеримость?

📋 2) Скоринг 0–50 (0–2 × вес) + штраф
Оцени 0/1/2 и умножь на вес для каждого критерия:

| Критерий | Вес | Оценка 0/1/2 |
|---|---|---|
| Прямая связь с ARPU/выручкой | ×5 | 0/1/2 |
| Близость к оплате (paywall/платёжка/корзина) | ×5 | 0/1/2 |
| Ожидаемое влияние на conversion | ×4 | 0/1/2 |
| Retention/LTV (привычка/регулярность) | ×3 | 0/1/2 |
| Core-воронка (марафон/квесты/яйца/лидерборд) | ×4 | 0/1/2 |
| Охват релевантной аудитории | ×3 | 0/1/2 |
| Частота касаний | ×2 | 0/1/2 |
| Персонализация/триггерность/соревновательность | ×2 | 0/1/2 |
| Энэйблерность (разблокирует монетизацию или core-воронку) | ×4 | 0/1/2 |
| Потенциал масштаба/тиражируемость | ×2 | 0/1/2 |
| Стратегическая важность | ×2 | 0/1/2 |
| Новизна поверхности | ×1 | 0/1/2 |
| Денежная поверхность родителя (род. раздел с оффером/ценой/призывом) | ×3 | 0/1/2 |

Штраф (−0…−8):
- высокий риск негативного ARPU/retention или высокая неопределённость: −4…−8
- средний: −2…−3
- низкий: 0…−1

Каппинг: если сумма > 50, округли до 50.

📋 3) Правила-исключения и "потолки" (важнее баллов)

3.1. Жёсткие правила:
- Если фича вероятно снижает ARPU → XS (если нет сильных доказательств обратного).
- Если фича меняет paywall/платёжку/оффер и ожидается рост conversion → не ниже M, часто L–XL.
- Если фича — энэйблер монетизации (конфиг paywall/оффера/платёжки с бэка, платформа экспериментов именно для монетизации) → XL при достаточном охвате.

3.2. XL через привычку в core-воронке:
- Если фича создаёт регулярный триггер (≥2 раза в неделю или ежедневно) + соревновательность/соцсравнение/персонализация + ведёт в core-экран (марафон/лидерборд/квест) → XL, даже без прямой оплаты.

3.3. L через "разнообразие контента" в core:
- Если фича системно увеличивает разнообразие/глубину потребления контента внутри марафона/квестов и ожидаемо влияет на продления/удержание платящих → минимум L, если охват не совсем узкий.

3.4. Потолки без доказательств:
- Онбординг многошаговый (≥4 экранов до продукта) без доказанного uplift → не выше S (из-за риска дропа).
- UX-упаковка near-payment (корзина/экран перед оплатой) без изменения оффера и без доказательств → не выше S.
- Витрина/компонент/слайдер/контейнер активностей без прямой привязки к core-воронке или оплате и без доказательств → XS (даже при большом охвате).

3.5. Коммерческие промо-слоты:
- Если это промо-баннер с ценой/оффером в родительском разделе + есть A/B и атрибуция → минимум M (даже если выручка внешняя), если не мешает core.

📋 4) Маппинг баллов в класс
0–10 → XS
11–20 → S
21–35 → M
36–45 → L
46–50 → XL

📋 5) ARPU-оценка
Дай качественный диапазон для:
- ARPU all users
- ARPU app users
и короткое обоснование (через conversion/retention/охват/частоту/риски).

📋 6) Вероятность совпадения
0–100% на основе: доказательств, измеримости, неизвестных, рисков.

Документ (БФТ):
---
${documentContext}
---
---

Верни ТОЛЬКО валидный JSON (без markdown-блоков, без пояснений) следующей структуры:
{
  "class": { "title": "Класс масштаба", "value": "<один из: XS, S, M, L, XL>" },
  "percentClass": { "title": "Вероятность совпадения", "value": <число 0-100> },
  "descClass": { "title": "Обоснование", "value": "<детальное обоснование на русском языке, минимум 10 символов. Формат:\nНормализация: <3-6 строк>\nПрямая связь с ARPU/выручкой: 0/1/2 (×5) = <балл> — обоснование\nБлизость к оплате: 0/1/2 (×5) = <балл> — обоснование\nОжидаемое влияние на conversion: 0/1/2 (×4) = <балл> — обоснование\nRetention/LTV: 0/1/2 (×3) = <балл> — обоснование\nCore-воронка: 0/1/2 (×4) = <балл> — обоснование\nОхват релевантной аудитории: 0/1/2 (×3) = <балл> — обоснование\nЧастота касаний: 0/1/2 (×2) = <балл> — обоснование\nПерсонализация/триггерность/соревновательность: 0/1/2 (×2) = <балл> — обоснование\nЭнэйблерность: 0/1/2 (×4) = <балл> — обоснование\nПотенциал масштаба/тиражируемость: 0/1/2 (×2) = <балл> — обоснование\nСтратегическая важность: 0/1/2 (×2) = <балл> — обоснование\nНовизна поверхности: 0/1/2 (×1) = <балл> — обоснование\nДенежная поверхность родителя: 0/1/2 (×3) = <балл> — обоснование\nШтраф: <от 0 до -8> — обоснование\nИтого: <сумма> баллов → Класс\nПравила-исключения: <применённые правила или 'нет'>\nARPU all users: <диапазон> — обоснование\nARPU app users: <диапазон> — обоснование" >
  },
  "metrics": ["<метрика 1>", "<метрика 2>"],
  "arpuAllUsers": { "title": "ARPU all users", "value": "<диапазон, напр. ±0-0.5%>" },
  "arpuAppUsers": { "title": "ARPU app users", "value": "<диапазон, напр. ±0-1%>" }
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
              timeout: 240_000, // 4 минуты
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
