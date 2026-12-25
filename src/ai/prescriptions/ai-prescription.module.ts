import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  AiPrescriptionAnalysis,
  AiPrescriptionAnalysisSchema,
} from '../schemas';
import { AiPrescriptionService } from './ai-prescription.service';
import { AiPrescriptionController } from './ai-prescription.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AiPrescriptionAnalysis.name, schema: AiPrescriptionAnalysisSchema },
    ]),
  ],
  controllers: [AiPrescriptionController],
  providers: [AiPrescriptionService],
  exports: [AiPrescriptionService],
})
export class AiPrescriptionModule {}
