import {
  Controller,
  Post,
  Body,
  Res,
  HttpStatus,
  HttpCode,
} from "@nestjs/common";
import { Response } from "express";
import { ResearchOrchestratorService } from "./services/research-orchestrator.service";
import { ConductResearchDto } from "./dto/conduct-research.dto";
import type { OrchestratorResponse, ResearchSSEEvent } from "../common/types";

@Controller("api/research")
export class ResearchController {
  constructor(private readonly orchestrator: ResearchOrchestratorService) {}

  /**
   * SSE-эндпоинт (POST): стримит прогресс пайплайна в реальном времени.
   * Клиент получает события stage_started → stage_completed → result/rejected/error.
   *
   * Используем POST + ручная запись в Response, чтобы передавать confluenceUrl
   * в теле запроса (URL может быть длинным и не влезть в query-string).
   */
  @Post("stream")
  @HttpCode(HttpStatus.OK)
  async streamResearch(
    @Body() dto: ConductResearchDto,
    @Res() res: Response,
  ): Promise<void> {
    // Устанавливаем SSE-заголовки
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no"); // отключает буферизацию в nginx
    res.flushHeaders();

    const event$ = this.orchestrator.conductResearchStream(
      dto.confluenceUrl,
      dto.metrics,
      dto.additionalInfo,
    );

    const subscription = event$.subscribe({
      next: (event: ResearchSSEEvent) => {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      },
      complete: () => {
        res.end();
      },
      error: (err) => {
        const errorEvent: ResearchSSEEvent = {
          type: "error",
          message:
            err instanceof Error ? err.message : "Неизвестная ошибка пайплайна",
          code: "UNKNOWN",
        };
        res.write(`data: ${JSON.stringify(errorEvent)}\n\n`);
        res.end();
      },
    });

    // Если клиент закрывает соединение — отписываемся
    res.on("close", () => {
      subscription.unsubscribe();
    });
  }

  /**
   * Старый синхронный POST-эндпоинт — оставлен для обратной совместимости.
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  async conductResearch(
    @Body() dto: ConductResearchDto,
  ): Promise<OrchestratorResponse> {
    return this.orchestrator.conductResearch(
      dto.confluenceUrl,
      dto.metrics,
      dto.additionalInfo,
    );
  }
}
