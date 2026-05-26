import { Controller, Post, Body, HttpCode, HttpStatus } from "@nestjs/common";
import { ResearchOrchestratorService } from "./services/research-orchestrator.service";
import { ConductResearchDto } from "./dto/conduct-research.dto";
import type { OrchestratorResponse } from "../common/types";

@Controller("api/research")
export class ResearchController {
  constructor(private readonly orchestrator: ResearchOrchestratorService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async conductResearch(
    @Body() dto: ConductResearchDto,
  ): Promise<OrchestratorResponse> {
    return this.orchestrator.conductResearch(dto.confluenceUrl, dto.metrics);
  }
}
