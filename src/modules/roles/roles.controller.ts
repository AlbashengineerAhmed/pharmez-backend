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
import {
  AssignRolePrivilegesDto,
  CreateRoleDto,
  UpdateRoleDto,
} from './dto/role.dto';
import { RolesService } from './roles.service';

@ApiTags('Roles')
@Controller('roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'List all RBAC roles with assigned privileges' })
  @Get()
  list(@Query() query: PaginationQueryDto) {
    return this.rolesService.list(query);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Get role by ID' })
  @Get(':id')
  findById(@Param('id') id: string) {
    return this.rolesService.findById(id);
  }

  @Auth([RoleSlug.SUPER_ADMIN, RoleSlug.ADMIN])
  @ApiOperation({ summary: 'Create a custom RBAC role' })
  @Post()
  create(@Body() dto: CreateRoleDto) {
    return this.rolesService.create(dto);
  }

  @Auth([RoleSlug.SUPER_ADMIN, RoleSlug.ADMIN])
  @ApiOperation({ summary: 'Update role metadata or privileges' })
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateRoleDto) {
    return this.rolesService.update(id, dto);
  }

  @Auth([RoleSlug.SUPER_ADMIN, RoleSlug.ADMIN])
  @ApiOperation({ summary: 'Replace privilege set on a role' })
  @Patch(':id/privileges')
  assignPrivileges(
    @Param('id') id: string,
    @Body() dto: AssignRolePrivilegesDto,
  ) {
    return this.rolesService.assignPrivileges(id, dto);
  }

  @Auth([RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Soft delete a non-system role' })
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.rolesService.remove(id);
  }
}
