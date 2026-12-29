import { ArrayMinSize, ArrayUnique, IsArray, IsInt, Min } from 'class-validator';

export class PasarAlTitularDto {
  /** Cuotas (pagadas o pendientes) de otros participantes que pasan al titular. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids_detalle!: number[];
}
