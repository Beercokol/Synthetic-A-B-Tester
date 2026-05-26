import { Controller, Get } from '@nestjs/common';
import { METRICS } from './metrics.service';

@Controller('api/metrics')
export class MetricsController {
  @Get()
  findAll() {
    return METRICS;
  }
}
