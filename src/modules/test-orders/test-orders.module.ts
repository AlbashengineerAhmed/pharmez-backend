import { Module } from '@nestjs/common';
import { TestOrdersController } from './test-orders.controller';
import { TestOrdersService } from './test-orders.service';

@Module({
  controllers: [TestOrdersController],
  providers: [TestOrdersService],
  exports: [TestOrdersService],
})
export class TestOrdersModule {}
