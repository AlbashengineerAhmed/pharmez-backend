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
import { User } from '../../common/decorators/user.decorator';
import { AccountStatus, IAuthenticatedUser, RoleSlug } from '../../common/types';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import {
  AdminAssignUserRoleDto,
  AdminUpdateUserStatusDto,
  CreateAddressDto,
  UpdateAddressDto,
  UpdateProfileDto,
} from './dto/user.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Auth()
  @ApiOperation({ summary: 'Get authenticated customer/staff profile' })
  @Get('me')
  getMe(@User() user: IAuthenticatedUser) {
    return this.usersService.getMyProfile(user._id);
  }

  @Auth()
  @ApiOperation({ summary: 'Update authenticated profile details' })
  @Patch('me')
  updateMe(@User() user: IAuthenticatedUser, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateMyProfile(user._id, dto);
  }

  @Auth()
  @ApiOperation({ summary: 'List current user delivery addresses' })
  @Get('me/addresses')
  listAddresses(@User() user: IAuthenticatedUser) {
    return this.usersService.listAddresses(user._id);
  }

  @Auth()
  @ApiOperation({ summary: 'Add delivery address' })
  @Post('me/addresses')
  createAddress(@User() user: IAuthenticatedUser, @Body() dto: CreateAddressDto) {
    return this.usersService.createAddress(user._id, dto);
  }

  @Auth()
  @ApiOperation({ summary: 'Update delivery address' })
  @Patch('me/addresses/:addressId')
  updateAddress(
    @User() user: IAuthenticatedUser,
    @Param('addressId') addressId: string,
    @Body() dto: UpdateAddressDto,
  ) {
    return this.usersService.updateAddress(user._id, addressId, dto);
  }

  @Auth()
  @ApiOperation({ summary: 'Set default delivery address' })
  @Patch('me/addresses/:addressId/default')
  setDefaultAddress(
    @User() user: IAuthenticatedUser,
    @Param('addressId') addressId: string,
  ) {
    return this.usersService.setDefaultAddress(user._id, addressId);
  }

  @Auth()
  @ApiOperation({ summary: 'Delete delivery address' })
  @Delete('me/addresses/:addressId')
  deleteAddress(
    @User() user: IAuthenticatedUser,
    @Param('addressId') addressId: string,
  ) {
    return this.usersService.deleteAddress(user._id, addressId);
  }

  @Auth()
  @ApiOperation({ summary: 'Get saved favorite medicine & pharmacy IDs' })
  @Get('me/favorites')
  getFavorites(@User() user: IAuthenticatedUser) {
    return this.usersService.getFavorites(user._id);
  }

  @Auth()
  @ApiOperation({ summary: 'Toggle favorite medicine' })
  @Post('me/favorites/medicines/:medicineId')
  toggleFavMedicine(
    @User() user: IAuthenticatedUser,
    @Param('medicineId') medicineId: string,
  ) {
    return this.usersService.toggleFavoriteMedicine(user._id, medicineId);
  }

  @Auth()
  @ApiOperation({ summary: 'Toggle favorite pharmacy' })
  @Post('me/favorites/pharmacies/:pharmacyId')
  toggleFavPharmacy(
    @User() user: IAuthenticatedUser,
    @Param('pharmacyId') pharmacyId: string,
  ) {
    return this.usersService.toggleFavoritePharmacy(user._id, pharmacyId);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: list paginated users' })
  @Get()
  adminList(
    @Query()
    query: PaginationQueryDto & { role?: RoleSlug; status?: AccountStatus },
  ) {
    return this.usersService.adminListUsers(query);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: get user by ID' })
  @Get(':id')
  adminGet(@Param('id') id: string) {
    return this.usersService.adminGetUser(id);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: activate/suspend/block user' })
  @Patch(':id/status')
  adminUpdateStatus(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdminUpdateUserStatusDto,
  ) {
    return this.usersService.adminUpdateStatus(actor, id, dto);
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: assign role and optional pharmacy tenant' })
  @Patch(':id/role')
  adminAssignRole(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdminAssignUserRoleDto,
  ) {
    return this.usersService.adminAssignRole(actor, id, dto);
  }

  @Auth([RoleSlug.SUPER_ADMIN, RoleSlug.ADMIN])
  @ApiOperation({ summary: 'Admin: soft delete user' })
  @Delete(':id')
  adminDelete(@User() actor: IAuthenticatedUser, @Param('id') id: string) {
    return this.usersService.adminSoftDelete(actor, id);
  }
}
