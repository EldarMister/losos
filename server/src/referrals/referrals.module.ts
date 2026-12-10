import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { PhoneAuthModule } from "../auth/phone-auth.module";
import { AdminSecurityModule } from "../admin/admin-security.module";
import { AdminTokenGuard, type AdminRequest } from "../admin/admin-token.guard";
import { AdminAuditInterceptor } from "../admin/admin-audit.interceptor";
import { RequirePermissions } from "../admin/admin-permissions";
import {
  AdjustBonusDto,
  AdminReferralsQueryDto,
  ApplyReferralCodeDto,
  CustomerPhoneParamDto,
  UpdateReferralSettingsDto,
} from "./referrals.dto";
import { ReferralsService } from "./referrals.service";

const bearer = (authorization: string | undefined) => authorization?.replace(/^Bearer\s+/i, "").trim() || "";

@Controller("referrals")
export class ReferralsController {
  constructor(private readonly referrals: ReferralsService) {}

  @Get("program")
  @Header("Cache-Control", "no-store")
  program() {
    return this.referrals.program();
  }

  @Get("me")
  @Header("Cache-Control", "no-store")
  me(@Query("phone") phone: string | undefined, @Headers("authorization") authorization: string | undefined) {
    return this.referrals.me(phone || "", bearer(authorization));
  }

  @Post("apply")
  @HttpCode(200)
  apply(
    @Query("phone") phone: string | undefined,
    @Headers("authorization") authorization: string | undefined,
    @Body() dto: ApplyReferralCodeDto,
  ) {
    return this.referrals.apply(phone || "", bearer(authorization), dto.code);
  }
}

@Controller("admin/referrals")
@UseGuards(AdminTokenGuard)
@UseInterceptors(AdminAuditInterceptor)
export class AdminReferralsController {
  constructor(private readonly referrals: ReferralsService) {}

  @Get("settings")
  @RequirePermissions("referrals.view")
  settings() {
    return this.referrals.settings();
  }

  @Patch("settings")
  @RequirePermissions("referrals.edit")
  updateSettings(@Req() request: AdminRequest, @Body() dto: UpdateReferralSettingsDto) {
    return this.referrals.updateSettings(dto, request.staff);
  }

  @Get()
  @RequirePermissions("referrals.view")
  list(@Query() query: AdminReferralsQueryDto) {
    return this.referrals.list(query.search, query.limit, query.offset);
  }

  @Get(":phone")
  @RequirePermissions("referrals.view")
  detail(@Param() params: CustomerPhoneParamDto) {
    return this.referrals.detail(params.phone);
  }

  @Post(":phone/adjust")
  @HttpCode(200)
  @RequirePermissions("referrals.edit")
  adjust(@Req() request: AdminRequest, @Param() params: CustomerPhoneParamDto, @Body() dto: AdjustBonusDto) {
    return this.referrals.adjust(params.phone, dto.delta, dto.reason, request.staff);
  }
}

@Module({
  imports: [PhoneAuthModule, AdminSecurityModule],
  controllers: [ReferralsController, AdminReferralsController],
  providers: [ReferralsService],
  exports: [ReferralsService],
})
export class ReferralsModule {}
