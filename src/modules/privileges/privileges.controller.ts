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
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { CreatePrivilegeDto, UpdatePrivilegeDto } from './dto/privilege.dto';
import { PrivilegesService } from './privileges.service';

@ApiTags('Privileges')
@Controller('privileges')
export class PrivilegesController {
  constructor(private readonly privilegesService: PrivilegesService) {}

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'List all platform privileges' })
  @Get()
  list(@Query() query: PaginationQueryDto & { module?: string }) {
    return this.privilegesService.list(query);
  }

  @Auth([RoleSlug.SUPER_ADMIN, RoleSlug.ADMIN])
  @ApiOperation({ summary: 'Create privilege key' })
  @Post()
  create(@Body() dto: CreatePrivilegeDto) {
    return this.privilegesService.create(dto);
  }

  @Auth([RoleSlug.SUPER_ADMIN, RoleSlug.ADMIN])
  @ApiOperation({ summary: 'Update privilege' })
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdatePrivilegeDto) {
    return this.privilegesService.update(id, dto);
  }

  @Auth([RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Soft delete privilege' })
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.privilegesService.remove(id);
  }
}
