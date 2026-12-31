import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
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

import { CreateDetalleTransaccionDto } from './create-detalle-transaccion.dto';
import { CuotaProgramadaDto } from './cuota-programada.dto';


export class CreateTransaccionDto {
  @IsDateString()
  fecha!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  monto!: number;

  @IsInt()
  @Min(1)
  id_tipo_transaccion!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  id_tipo_cuota?: number;

  @IsInt()
  @Min(1)
  id_metodo_pago!: number;

  @IsInt()
  @Min(1)
  id_categoria!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  id_subcategoria?: number | null;

  @IsInt()
  @Min(1)
  id_estado!: number;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  descripcion?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(75)
  comentario?: string | null;

  @IsOptional()
  @IsBoolean()
  pago_variable?: boolean;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  intereses?: number;

  @IsOptional()
  @IsBoolean()
  cuotas_sin_intereses?: boolean;

  @IsOptional()
  @IsBoolean()
  recordatorio_pago?: boolean;

  @IsBoolean()
  pagocompartido!: boolean;

  @IsOptional()
  @IsBoolean()
  titular_cuota_unica_pagada?: boolean;

  @IsOptional()
  @IsBoolean()
  titular_primera_cuota_pagada?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  cantidad_cuotas_titular?: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CuotaProgramadaDto)
  cuotas_titular?: CuotaProgramadaDto[];

  /** Catalogo tipo_periodicidad: 1 = dia fijo del mes, 2 = quincenal, 3 = fin de mes, 4 = pago unico. */
  @IsOptional()
  @IsIn([1, 2, 3, 4])
  id_tipo_periodicidad_titular?: number | null;

  /** Obligatorio con dia fijo; en los demas tipos se ignora. */
  @ValidateIf((dto) => dto.id_tipo_periodicidad_titular === 1)
  @IsInt()
  @Min(1)
  @Max(31)
  dia_programado_titular?: number | null;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateDetalleTransaccionDto)
  participantes_detalle?: CreateDetalleTransaccionDto[];
}






