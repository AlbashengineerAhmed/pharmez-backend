import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { IAuthenticatedUser } from '../../common/types';
import { CreateChronicDiseaseDto } from './dto/medical.dto';
import { MedicalService } from './medical.service';

@ApiTags('Medical Records')
@Controller('medical/chronic-diseases')
export class MedicalController {
  constructor(private readonly medicalService: MedicalService) {}

  @Auth()
  @ApiOperation({ summary: 'List own patient chronic condition & allergy records (owner-only)' })
  @Get()
  listMine(@User() actor: IAuthenticatedUser) {
    return this.medicalService.listMyRecords(actor);
  }

  @Auth()
  @ApiOperation({ summary: 'Store personal allergy / chronic condition note with consent' })
  @Post()
  create(
    @User() actor: IAuthenticatedUser,
    @Body() dto: CreateChronicDiseaseDto,
  ) {
    return this.medicalService.createRecord(actor, dto);
  }

  @Auth()
  @ApiOperation({ summary: 'Remove personal medical note' })
  @Delete(':id')
  remove(@User() actor: IAuthenticatedUser, @Param('id') id: string) {
    return this.medicalService.deleteMyRecord(actor, id);
  }
}
