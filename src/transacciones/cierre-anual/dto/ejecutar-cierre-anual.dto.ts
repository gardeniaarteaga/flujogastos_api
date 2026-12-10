import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

/**
 * Ejecucion del cierre anual. Los conteos esperados son los que el
 * administrador vio en la vista previa: si no coinciden, no se borra nada.
 */
export class EjecutarCierreAnualDto {
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  anio!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  transacciones_esperadas!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  cuotas_esperadas!: number;
}
