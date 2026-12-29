import { Controller, Headers, Post } from '@nestjs/common';

import { NotificacionesService } from '../notificaciones/notificaciones.service';
import { InteresesService } from './intereses.service';

@Controller('intereses')
export class InteresesController {
  constructor(
    private readonly interesesService: InteresesService,
    private readonly notificacionesService: NotificacionesService,
  ) {}

  @Post('calcular')
  async calculateDailyIntereses(@Headers('x-user-id') authenticatedUserId?: string) {
    const parsedUserId = Number(authenticatedUserId);
    const idUsuario =
      Number.isInteger(parsedUserId) && parsedUserId > 0 ? parsedUserId : null;

    const resultado = await this.interesesService.calculateDailyIntereses(
      'manual',
      idUsuario,
    );

    await this.notificacionesService.deleteLeidasSafely();

    return resultado;
  }
}
