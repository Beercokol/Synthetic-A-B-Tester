import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { HttpModule } from "@nestjs/axios";
import { ResearchController } from "./research.controller";
import { ConfluenceMcpService } from "./services/confluence-mcp.service";
import { VectorKnowledgeBaseService } from "./services/vector-knowledge-base.service";
import { LlmService } from "./services/llm.service";
import { ResearchOrchestratorService } from "./services/research-orchestrator.service";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [".env"],
      ignoreEnvFile: false,
    }),
    HttpModule.register({ timeout: 5 * 60_000 }),
  ],
  controllers: [ResearchController],
  providers: [
    ConfluenceMcpService,
    VectorKnowledgeBaseService,
    LlmService,
    ResearchOrchestratorService,
  ],
})
export class ResearchModule {}
