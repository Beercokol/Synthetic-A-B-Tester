import { IsString, IsUrl, IsArray, IsOptional } from "class-validator";

export class ConductResearchDto {
  @IsUrl(
    {
      protocols: ["https"],
      require_protocol: true,
    },
    { message: "confluenceUrl must be a valid HTTPS URL" },
  )
  confluenceUrl!: string;

  @IsString()
  @IsOptional()
  additionalInfo?: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  metrics?: string[];
}
