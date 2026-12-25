import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppService } from './app.service';

@ApiTags('Health')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) { }

  @ApiOperation({ summary: 'Service liveness check' })
  @Get('health')
  health() {
    return this.appService.getHealth();
  }

  @ApiOperation({ summary: 'Service readiness check (MongoDB connectivity)' })
  @Get('health/ready')
  ready() {
    return this.appService.getReadiness();
  }
}
