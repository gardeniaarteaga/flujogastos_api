import { PartialType } from '@nestjs/mapped-types';
import { IsBoolean, IsOptional } from 'class-validator';

import { CreateTransaccionDto } from './create-transaccion.dto';

export class UpdateTransaccionDto extends PartialType(CreateTransaccionDto) {
  /**
   * Cuando cambia la forma de pago de una transaccion con cuotas pagadas:
   * true  -> se actualizan todas las cuotas (pagadas y pendientes).
   * false -> solo se actualizan las cuotas pendientes (por defecto).
   */
  @IsOptional()
  @IsBoolean()
  aplicar_metodo_pago_a_pagadas?: boolean;
}
