import { Module } from '@nestjs/common';

import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { InteresesController } from './intereses.controller';
import { InteresesSchedulerService } from './intereses-scheduler.service';
import { InteresesService } from './intereses.service';

@Module({
  imports: [NotificacionesModule],
  controllers: [InteresesController],
  providers: [InteresesService, InteresesSchedulerService],
  exports: [InteresesService],
})
export class InteresesModule {}
