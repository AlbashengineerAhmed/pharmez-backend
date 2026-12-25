import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { IAuthenticatedUser } from '../../common/types';
import { AiQuotaGuard } from '../common/ai-quota.guard';
import { AiSearchService } from './ai-search.service';

class SmartMedicineSearchDto {
  @IsString()
  @MaxLength(300)
  query: string;

  @IsOptional()
  @IsString()
  pharmacyId?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maxPrice?: number;

  @IsOptional()
  @IsIn(['ar', 'en', 'ar-EG'])
  language?: 'ar' | 'en' | 'ar-EG';
}

@ApiTags('AI Smart Search')
@Controller('ai/search')
export class AiSearchController {
  constructor(private readonly searchService: AiSearchService) {}

  @Post('medicines')
  @UseGuards(AiQuotaGuard)
  @Auth()
  @ApiOperation({ summary: 'Natural-language grounded medicine catalog search' })
  searchMedicines(
    @User() actor: IAuthenticatedUser,
    @Body() dto: SmartMedicineSearchDto,
  ) {
    return this.searchService.smartSearchMedicines(actor, dto);
  }
}
