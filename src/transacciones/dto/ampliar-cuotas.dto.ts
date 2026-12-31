import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  Max,
  Min,
  ValidateIf,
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

  /** Periodicidad de las cuotas (catalogo tipo_periodicidad). */
  @IsOptional()
  @IsIn([1, 2, 3, 4])
  id_tipo_periodicidad?: number | null;

  /** Obligatorio con dia fijo; en los demas tipos se ignora. */
  @ValidateIf((dto) => dto.id_tipo_periodicidad === 1)
  @IsInt()
  @Min(1)
  @Max(31)
  dia_programado?: number | null;
}
