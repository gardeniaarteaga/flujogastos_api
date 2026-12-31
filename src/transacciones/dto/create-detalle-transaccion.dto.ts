import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { CuotaProgramadaDto } from './cuota-programada.dto';

export class CreateDetalleTransaccionDto {
  @IsInt()
  @Min(1)
  id_participante!: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  monto!: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0)
  @Max(100)
  porcentaje?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  cantidad_cuotas?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  id_metodo_pago?: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CuotaProgramadaDto)
  cuotas?: CuotaProgramadaDto[];

  @IsOptional()
  @IsBoolean()
  primera_cuota_pagada?: boolean;

  /** Nota opcional del participante; vacia o ausente se guarda como null. */
  @IsOptional()
  @IsString()
  @MaxLength(75)
  nota?: string | null;

  /** Catalogo tipo_periodicidad: 1 = dia fijo del mes, 2 = quincenal, 3 = fin de mes, 4 = pago unico. */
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


