import { Controller, Headers, Post } from '@nestjs/common';

import { InteresesService } from './intereses.service';

@Controller('intereses')
export class InteresesController {
  constructor(private readonly interesesService: InteresesService) {}

  @Post('calcular')
  calculateDailyIntereses(@Headers('x-user-id') authenticatedUserId?: string) {
    const parsedUserId = Number(authenticatedUserId);
    const idUsuario =
      Number.isInteger(parsedUserId) && parsedUserId > 0 ? parsedUserId : null;

    return this.interesesService.calculateDailyIntereses('manual', idUsuario);
  }
}
