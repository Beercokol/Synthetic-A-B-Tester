import { Controller, Post, Body } from '@nestjs/common';
import { generateResearchResult } from './research.service';
import type { ResearchRequest, ResearchResult } from '../common/types';

@Controller('api/research')
export class ResearchController {
  @Post()
  conductResearch(@Body() body: ResearchRequest): ResearchResult {
    return generateResearchResult(body.metrics);
  }
}
