import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { RoleSlug } from '../../common/types';
import {
  CreateMedicineDto,
  ListMedicinesQueryDto,
  UpdateMedicineDto,
} from './dto/medicine.dto';
import { MedicinesService } from './medicines.service';

@ApiTags('Medicines')
@Controller('medicines')
export class MedicinesController {
  constructor(private readonly medicinesService: MedicinesService) {}

  @ApiOperation({ summary: 'Browse and filter global medicine catalog' })
  @Get()
  list(@Query() query: ListMedicinesQueryDto) {
    return this.medicinesService.list(query);
  }

  @ApiOperation({ summary: 'Get medicine details and approved pharmacy prices' })
  @Get(':slugOrId')
  details(@Param('slugOrId') slugOrId: string) {
    return this.medicinesService.findDetails(slugOrId);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: create medicine catalog record' })
  @Post()
  create(@Body() dto: CreateMedicineDto) {
    return this.medicinesService.create(dto);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: update medicine details' })
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateMedicineDto) {
    return this.medicinesService.update(id, dto);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: soft delete / deactivate medicine' })
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.medicinesService.softDelete(id);
  }
}
