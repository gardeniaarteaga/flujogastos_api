import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsNumber,
  Min,
  ValidateNested,
} from 'class-validator';

export class CuotaAdicionalDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  monto!: number;

  @IsDateString()
  fecha_programada!: string;
}

export class AmpliarCuotasDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => CuotaAdicionalDto)
  cuotas!: CuotaAdicionalDto[];
}
