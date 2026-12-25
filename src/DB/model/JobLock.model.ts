import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type JobLockDocument = HydratedDocument<JobLock>;

@Schema({ timestamps: true, collection: 'jobLocks' })
export class JobLock {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true })
  jobName: string;

  @Prop({ type: Date, required: true })
  lockedUntil: Date;

  @Prop({ type: Date })
  lastSuccessAt?: Date;
}

export const JobLockSchema = SchemaFactory.createForClass(JobLock);
