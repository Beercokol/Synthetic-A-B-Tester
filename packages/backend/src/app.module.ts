import { Module } from '@nestjs/common';
import { MetricsModule } from './metrics/metrics.module';
import { ResearchModule } from './research/research.module';

@Module({
  imports: [MetricsModule, ResearchModule],
})
export class AppModule {}
