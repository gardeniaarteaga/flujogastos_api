import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  Min,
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
}
