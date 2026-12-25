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
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { RoleSlug } from '../../common/types';
import {
  CreateMedicalTestDto,
  UpdateMedicalTestDto,
} from './dto/medical-test.dto';
import { TestsService } from './tests.service';

@ApiTags('Medical Tests')
@Controller('tests')
export class TestsController {
  constructor(private readonly testsService: TestsService) {}

  @ApiOperation({ summary: 'List diagnostic medical tests catalog' })
  @Get()
  list(@Query() query: PaginationQueryDto & { category?: string }) {
    return this.testsService.list(query);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: create diagnostic test item' })
  @Post()
  create(@Body() dto: CreateMedicalTestDto) {
    return this.testsService.create(dto);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: update diagnostic test item' })
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateMedicalTestDto) {
    return this.testsService.update(id, dto);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: remove diagnostic test item' })
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.testsService.remove(id);
  }
}
