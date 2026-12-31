import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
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

export class MontoRenovacionDto {
  @IsInt()
  @Min(1)
  id_participante!: number;

  /** Monto de cada cuota nueva del participante. */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  monto!: number;
}

export class RenovarCuotasDto {
  /** Fecha programada de cada cuota nueva; la primera es la fecha del nuevo ciclo. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @ArrayUnique()
  @IsDateString({}, { each: true })
  fechas!: string[];

  /** Solo pagos fijos: en los variables las cuotas se crean siempre en 0.00. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MontoRenovacionDto)
  montos?: MontoRenovacionDto[];

  /** Periodicidad de las fechas nuevas (catalogo tipo_periodicidad). */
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
