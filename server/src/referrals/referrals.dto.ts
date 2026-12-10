import { Transform, Type } from "class-transformer";
import { IsBoolean, IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, NotEquals } from "class-validator";
import { normalizeReferralCode } from "./bonus-ledger";

const trim = ({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value;

export class ApplyReferralCodeDto {
  @Transform(({ value }) => normalizeReferralCode(value))
  @IsString()
  @Length(4, 16, { message: "Введите промокод друга" })
  code!: string;
}

export class UpdateReferralSettingsDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) referrerBonus?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) inviteeBonus?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(10_000_000) minOrderAmount?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) maxBonusPaymentPercent?: number;
}

export class AdjustBonusDto {
  @Type(() => Number) @IsInt() @Min(-1_000_000) @Max(1_000_000) @NotEquals(0) delta!: number;
  @Transform(trim) @IsString() @Length(3, 200) reason!: string;
}

export class AdminReferralsQueryDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(80) search = "";
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 50;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) offset = 0;
}

export const CUSTOMER_PHONE_PATTERN = /^\+(?:996\d{9}|7\d{10})$/;
export class CustomerPhoneParamDto {
  @Matches(CUSTOMER_PHONE_PATTERN, { message: "Некорректный номер телефона" }) phone!: string;
}
