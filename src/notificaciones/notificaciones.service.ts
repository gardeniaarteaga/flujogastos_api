import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';

import { listAdminUserIds } from '../common/admin-visibility.util';
import { Participante } from '../participantes/entities/participante.entity';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { Notificacion } from './entities/notificacion.entity';

const NOTIFICACION_TIPO_PAGO_ASIGNADO = 'PAGO_ASIGNADO';
const NOTIFICACION_TIPO_COBRO_INGRESADO = 'COBRO_INGRESADO';
const NOTIFICACION_TIPO_PAGO_RECIBIDO = 'PAGO_RECIBIDO';
const NOTIFICACION_TIPO_DEUDA_CANCELADA = 'DEUDA_CANCELADA';
const TITULO_ULTIMA_CUOTA_PAGADA = 'Ultima cuota pagada';

type NotificacionResponse = {
  id_notificacion: number;
  id_usuario_destino: number;
  id_usuario_origen: number | null;
  id_transaccion: number | null;
  tipo: string;
  titulo: string;
  mensaje: string;
  leida: boolean;
  fecha_leida: Date | null;
  fecha_creacion: Date;
};

type MarkAllAsReadResponse = {
  updated: number;
  ids_notificacion: number[];
  fecha_leida: Date | null;
};

type PagoAsignadoNotificationInput = {
  idUsuarioOrigen: number;
  idTransaccion: number;
  descripcion: string | null;
  fecha: string;
  pagoVariable?: boolean;
  detalles: Array<{
    id?: number;
    id_participante: number;
    id_usuario_relacionado: number | null;
    monto: string | number;
    numero_cuota?: number;
  }>;
};

type CobroIngresadoNotificationInput = {
  idUsuarioOrigen: number;
  idTransaccion: number;
  descripcion: string | null;
  fecha: string;
  detalles: Array<{
    id_participante: number;
    id_usuario_relacionado: number | null;
    monto: string | number;
  }>;
};

type PagoRecibidoNotificationInput = {
  idUsuarioOrigen: number;
  idUsuarioDestino: number;
  idTransaccion: number;
  descripcion: string | null;
  fecha: string;
  /** Con este pago la transaccion quedo sin cuotas pendientes. */
  ultimaCuotaPagada?: boolean;
  /** Con este pago el participante termino de pagar todas sus cuotas (mas de una). */
  deudaCancelada?: boolean;
  detalles: Array<{
    id_participante: number;
    monto: string | number;
  }>;
};

@Injectable()
export class NotificacionesService implements OnModuleInit {
  private static readonly BUSINESS_TIME_ZONE = 'America/El_Salvador';
  private ensureSchemaPromise: Promise<void> | null = null;

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(Notificacion)
    private readonly notificacionesRepository: Repository<Notificacion>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureSchemaReady();
  }

  async findAll(idUsuario: number, limite = 8): Promise<{
    pendientes: number;
    items: NotificacionResponse[];
  }> {
    await this.ensureSchemaReady();

    const normalizedLimit = Math.min(Math.max(1, limite), 20);
    const [pendientes, items] = await Promise.all([
      this.notificacionesRepository.count({
        where: {
          id_usuario_destino: idUsuario,
          leida: false,
        },
      }),
      this.notificacionesRepository.find({
        where: {
          id_usuario_destino: idUsuario,
          leida: false,
        },
        order: { fecha_creacion: 'DESC', id_notificacion: 'DESC' },
        take: normalizedLimit,
      }),
    ]);

    return {
      pendientes,
      items: items.map((item) => this.toResponse(item)),
    };
  }

  /** Avisos sin leer de ultima cuota pagada: el titular debe finalizar o crear mas cuotas. */
  async findAccionesPendientes(
    idUsuario: number,
  ): Promise<Array<{ id_notificacion: number; id_transaccion: number }>> {
    await this.ensureSchemaReady();

    const pendientes = { id_usuario_destino: idUsuario, leida: false };
    const avisos = await this.notificacionesRepository.find({
      where: [
        { ...pendientes, tipo: NOTIFICACION_TIPO_DEUDA_CANCELADA },
        { ...pendientes, titulo: TITULO_ULTIMA_CUOTA_PAGADA },
      ],
    });

    return avisos.flatMap(({ id_notificacion, id_transaccion }) =>
      id_transaccion === null ? [] : [{ id_notificacion, id_transaccion }],
    );
  }

  async markAllAsRead(idUsuario: number): Promise<MarkAllAsReadResponse> {
    await this.ensureSchemaReady();

    const unreadNotifications = await this.notificacionesRepository.find({
      where: {
        id_usuario_destino: idUsuario,
        leida: false,
      },
    });

    if (unreadNotifications.length === 0) {
      return { updated: 0, ids_notificacion: [], fecha_leida: null };
    }

    const readAt = new Date();
    unreadNotifications.forEach((notification) => {
      notification.leida = true;
      notification.fecha_leida = readAt;
    });

    await this.notificacionesRepository.save(unreadNotifications);

    return {
      updated: unreadNotifications.length,
      ids_notificacion: unreadNotifications.map(
        (notification) => notification.id_notificacion,
      ),
      fecha_leida: readAt,
    };
  }

  /**
   * Limpieza silenciosa al calcular intereses: borra las leidas de TODOS los usuarios,
   * sin importar quien la ejecute. Un fallo aqui nunca afecta el calculo.
   */
  async deleteLeidasSafely(): Promise<void> {
    try {
      await this.ensureSchemaReady();
      await this.notificacionesRepository.delete({ leida: true });
    } catch (error) {
      console.error('No se pudieron borrar las notificaciones leidas', error);
    }
  }

  /** Notificaciones leidas de todos los usuarios. Solo administrador. */
  async countLeidas(idUsuario: number): Promise<{ total: number }> {
    await this.ensureSchemaReady();
    await this.ensureAdmin(idUsuario);

    return { total: await this.notificacionesRepository.countBy({ leida: true }) };
  }

  /** Borra las leidas de TODOS los usuarios; las no leidas no se tocan. Irreversible. */
  async deleteLeidas(idUsuario: number): Promise<{ eliminadas: number }> {
    await this.ensureSchemaReady();
    await this.ensureAdmin(idUsuario);

    const result = await this.notificacionesRepository.delete({ leida: true });
    return { eliminadas: result.affected ?? 0 };
  }

  private async ensureAdmin(idUsuario: number): Promise<void> {
    const adminIds = await listAdminUserIds(this.notificacionesRepository);

    if (!adminIds.includes(idUsuario)) {
      throw new ForbiddenException(
        'Solo el administrador puede borrar las notificaciones leidas',
      );
    }
  }

  async markAsRead(
    idNotificacion: number,
    idUsuario: number,
  ): Promise<NotificacionResponse> {
    await this.ensureSchemaReady();

    const notification = await this.notificacionesRepository.findOne({
      where: {
        id_notificacion: idNotificacion,
        id_usuario_destino: idUsuario,
      },
    });

    if (!notification) {
      throw new NotFoundException(
        `La notificacion con id ${idNotificacion} no existe para el usuario logueado`,
      );
    }

    if (!notification.leida) {
      notification.leida = true;
      notification.fecha_leida = new Date();
      await this.notificacionesRepository.save(notification);
    }

    return this.toResponse(notification);
  }

  async syncPagoAsignadoNotificationsSafely(
    input: PagoAsignadoNotificationInput,
  ): Promise<void> {
    try {
      await this.ensureSchemaReady();
      await this.notificacionesRepository.manager.transaction(async (manager) => {
        await this.syncPagoAsignadoNotifications(manager, input);
      });
    } catch (error) {
      console.warn(
        'No se pudieron sincronizar las notificaciones de pago asignado:',
        error,
      );
    }
  }

  async createCobroIngresadoNotificationsSafely(
    input: CobroIngresadoNotificationInput,
  ): Promise<void> {
    try {
      await this.ensureSchemaReady();
      await this.notificacionesRepository.manager.transaction(async (manager) => {
        await this.createCobroIngresadoNotifications(manager, input);
      });
    } catch (error) {
      console.warn(
        'No se pudieron crear las notificaciones de cobro ingresado:',
        error,
      );
    }
  }

  async createPagoRecibidoNotificationsSafely(
    input: PagoRecibidoNotificationInput,
  ): Promise<void> {
    try {
      await this.ensureSchemaReady();
      await this.notificacionesRepository.manager.transaction(async (manager) => {
        await this.createPagoRecibidoNotifications(manager, input);
      });
    } catch (error) {
      console.warn(
        'No se pudieron crear las notificaciones de pago recibido:',
        error,
      );
    }
  }

  async syncPagoAsignadoNotifications(
    manager: EntityManager,
    input: PagoAsignadoNotificationInput,
  ): Promise<void> {
    await manager.delete(Notificacion, {
      id_transaccion: input.idTransaccion,
      tipo: NOTIFICACION_TIPO_PAGO_ASIGNADO,
    });

    const detallesRelacionados = input.detalles.filter(
      (detalle) =>
        detalle.id_usuario_relacionado !== null &&
        detalle.id_usuario_relacionado !== input.idUsuarioOrigen,
    );

    if (detallesRelacionados.length === 0) {
      return;
    }

    const montoCentavosByUser = new Map<number, number>();

    if (input.pagoVariable) {
      // En pagos variables solo se notifica la ultima cuota definida (> 0)
      // de cada usuario, no el acumulado de todas sus cuotas.
      const ultimaCuotaByUser = new Map<
        number,
        (typeof detallesRelacionados)[number]
      >();

      for (const detalle of detallesRelacionados) {
        if (this.toCents(Number(detalle.monto)) <= 0) {
          continue;
        }

        const idUsuarioDestino = detalle.id_usuario_relacionado!;
        const actual = ultimaCuotaByUser.get(idUsuarioDestino);

        if (!actual || this.compareCuotas(detalle, actual) > 0) {
          ultimaCuotaByUser.set(idUsuarioDestino, detalle);
        }
      }

      for (const [idUsuarioDestino, detalle] of ultimaCuotaByUser) {
        montoCentavosByUser.set(
          idUsuarioDestino,
          this.toCents(Number(detalle.monto)),
        );
      }
    } else {
      for (const detalle of detallesRelacionados) {
        const idUsuarioDestino = detalle.id_usuario_relacionado!;
        montoCentavosByUser.set(
          idUsuarioDestino,
          (montoCentavosByUser.get(idUsuarioDestino) ?? 0) +
            this.toCents(Number(detalle.monto)),
        );
      }
    }

    if (montoCentavosByUser.size === 0) {
      return;
    }

    const nombreUsuarioOrigen = await this.resolveNombreUsuario(
      manager,
      input.idUsuarioOrigen,
    );
    const referenciaTransaccion =
      input.descripcion?.trim() || `transaccion del ${input.fecha}`;
    const notifications = Array.from(montoCentavosByUser.entries()).map(
      ([idUsuarioDestino, montoCentavos]) =>
        manager.create(Notificacion, {
          id_usuario_destino: idUsuarioDestino,
          id_usuario_origen: input.idUsuarioOrigen,
          id_transaccion: input.idTransaccion,
          tipo: NOTIFICACION_TIPO_PAGO_ASIGNADO,
          titulo: 'Pago asignado',
          mensaje: this.buildPagoAsignadoMessage(
            referenciaTransaccion,
            nombreUsuarioOrigen,
            montoCentavos,
          ),
          leida: false,
          fecha_leida: null,
        }),
    );

    await manager.save(Notificacion, notifications);
  }

  private compareCuotas(
    a: { id?: number; numero_cuota?: number },
    b: { id?: number; numero_cuota?: number },
  ): number {
    const cuotaDiff = (a.numero_cuota ?? 0) - (b.numero_cuota ?? 0);

    if (cuotaDiff !== 0) {
      return cuotaDiff;
    }

    return (a.id ?? 0) - (b.id ?? 0);
  }

  private async resolveNombreUsuario(
    manager: EntityManager,
    idUsuario: number,
  ): Promise<string> {
    const usuario = await manager.findOne(Usuario, {
      where: { id_usuario: idUsuario },
    });

    return usuario?.nombre_completo?.trim() || usuario?.username || 'Alguien';
  }

  async createCobroIngresadoNotifications(
    manager: EntityManager,
    input: CobroIngresadoNotificationInput,
  ): Promise<void> {
    const detallesRelacionados = input.detalles.filter(
      (detalle) =>
        detalle.id_usuario_relacionado !== null &&
        detalle.id_usuario_relacionado !== input.idUsuarioOrigen &&
        this.toCents(Number(detalle.monto)) > 0,
    );

    if (detallesRelacionados.length === 0) {
      return;
    }

    const participantes = await manager.find(Participante, {
      where: {
        id_participante: In(
          Array.from(new Set(detallesRelacionados.map((detalle) => detalle.id_participante))),
        ),
      },
    });
    const participantesMap = new Map(
      participantes.map((participante) => [
        participante.id_participante,
        participante.nombre_participante,
      ]),
    );
    const detallesByUser = new Map<
      number,
      {
        montoCentavos: number;
        participantes: Set<string>;
      }
    >();

    for (const detalle of detallesRelacionados) {
      const idUsuarioDestino = detalle.id_usuario_relacionado!;
      const currentEntry = detallesByUser.get(idUsuarioDestino) ?? {
        montoCentavos: 0,
        participantes: new Set<string>(),
      };
      const participanteNombre = participantesMap.get(detalle.id_participante)?.trim();

      currentEntry.montoCentavos += this.toCents(Number(detalle.monto));

      if (participanteNombre) {
        currentEntry.participantes.add(participanteNombre);
      }

      detallesByUser.set(idUsuarioDestino, currentEntry);
    }

    const referenciaTransaccion =
      input.descripcion?.trim() || `transaccion del ${input.fecha}`;
    const notifications = Array.from(detallesByUser.entries()).map(
      ([idUsuarioDestino, detail]) =>
        manager.create(Notificacion, {
          id_usuario_destino: idUsuarioDestino,
          id_usuario_origen: input.idUsuarioOrigen,
          id_transaccion: input.idTransaccion,
          tipo: NOTIFICACION_TIPO_COBRO_INGRESADO,
          titulo: 'Cobro registrado',
          mensaje: this.buildCobroIngresadoMessage(
            referenciaTransaccion,
            detail.participantes,
            detail.montoCentavos,
          ),
          leida: false,
          fecha_leida: null,
        }),
    );

    await manager.save(Notificacion, notifications);
  }

  async createPagoRecibidoNotifications(
    manager: EntityManager,
    input: PagoRecibidoNotificationInput,
  ): Promise<void> {
    if (
      input.idUsuarioDestino === input.idUsuarioOrigen ||
      input.detalles.length === 0
    ) {
      return;
    }

    const detallesValidos = input.detalles.filter(
      (detalle) => this.toCents(Number(detalle.monto)) > 0,
    );

    if (detallesValidos.length === 0) {
      return;
    }

    await manager.delete(Notificacion, {
      id_transaccion: input.idTransaccion,
      id_usuario_destino: input.idUsuarioDestino,
      id_usuario_origen: input.idUsuarioOrigen,
      // Un pago normal no borra un aviso previo de deuda cancelada.
      tipo: input.deudaCancelada
        ? In([NOTIFICACION_TIPO_PAGO_RECIBIDO, NOTIFICACION_TIPO_DEUDA_CANCELADA])
        : NOTIFICACION_TIPO_PAGO_RECIBIDO,
    });

    const participantes = await manager.find(Participante, {
      where: {
        id_participante: In(
          Array.from(new Set(detallesValidos.map((detalle) => detalle.id_participante))),
        ),
      },
    });
    const participantesMap = new Map(
      participantes.map((participante) => [
        participante.id_participante,
        participante.nombre_participante,
      ]),
    );
    const participantesPagadores = new Set<string>();
    let montoCentavos = 0;

    for (const detalle of detallesValidos) {
      montoCentavos += this.toCents(Number(detalle.monto));
      const participanteNombre = participantesMap.get(detalle.id_participante)?.trim();

      if (participanteNombre) {
        participantesPagadores.add(participanteNombre);
      }
    }

    if (montoCentavos <= 0) {
      return;
    }

    const referenciaTransaccion =
      input.descripcion?.trim() || `transaccion del ${input.fecha}`;
    const notification = manager.create(Notificacion, {
      id_usuario_destino: input.idUsuarioDestino,
      id_usuario_origen: input.idUsuarioOrigen,
      id_transaccion: input.idTransaccion,
      tipo: input.deudaCancelada
        ? NOTIFICACION_TIPO_DEUDA_CANCELADA
        : NOTIFICACION_TIPO_PAGO_RECIBIDO,
      titulo: input.deudaCancelada
        ? 'Deuda cancelada'
        : input.ultimaCuotaPagada
          ? TITULO_ULTIMA_CUOTA_PAGADA
          : 'Pago recibido',
      mensaje: input.deudaCancelada
        ? this.buildDeudaCanceladaMessage(
            referenciaTransaccion,
            participantesPagadores,
            montoCentavos,
          )
        : this.buildPagoRecibidoMessage(
            referenciaTransaccion,
            participantesPagadores,
            montoCentavos,
          ) +
          (input.ultimaCuotaPagada
            ? ' Era la ultima cuota: abre este aviso para finalizar o crear mas cuotas.'
            : ''),
      leida: false,
      fecha_leida: null,
    });

    await manager.save(Notificacion, notification);
  }

  private buildPagoAsignadoMessage(
    referenciaTransaccion: string,
    nombreUsuarioOrigen: string,
    montoCentavos: number,
  ): string {
    const monto = this.centsToAmount(montoCentavos).toFixed(2);

    return `${nombreUsuarioOrigen} te asigno un pago de $${monto} de ${referenciaTransaccion}.`;
  }

  private buildCobroIngresadoMessage(
    referenciaTransaccion: string,
    participantes: Set<string>,
    montoCentavos: number,
  ): string {
    const monto = this.centsToAmount(montoCentavos).toFixed(2);
    const participantesTexto =
      participantes.size > 0
        ? ` para ${Array.from(participantes).join(', ')}`
        : '';

    return `Se ingreso un cobro de $${monto}${participantesTexto} en ${referenciaTransaccion}.`;
  }

  private buildPagoRecibidoMessage(
    referenciaTransaccion: string,
    participantes: Set<string>,
    montoCentavos: number,
  ): string {
    const monto = this.centsToAmount(montoCentavos).toFixed(2);
    const participantesTexto =
      participantes.size > 0
        ? ` de ${Array.from(participantes).join(', ')}`
        : '';

    return `Se recibio un pago de $${monto}${participantesTexto} en ${referenciaTransaccion}.`;
  }

  private buildDeudaCanceladaMessage(
    referenciaTransaccion: string,
    participantes: Set<string>,
    montoCentavos: number,
  ): string {
    const monto = this.centsToAmount(montoCentavos).toFixed(2);
    const nombres = Array.from(participantes).join(', ') || 'El participante';

    return `${nombres} pago su ultima cuota de ${referenciaTransaccion} ($${monto}).`;
  }

  private toResponse(notification: Notificacion): NotificacionResponse {
    return {
      id_notificacion: notification.id_notificacion,
      id_usuario_destino: notification.id_usuario_destino,
      id_usuario_origen: notification.id_usuario_origen ?? null,
      id_transaccion: notification.id_transaccion ?? null,
      tipo: notification.tipo,
      titulo: notification.titulo,
      mensaje: notification.mensaje,
      leida: notification.leida,
      fecha_leida: notification.fecha_leida ?? null,
      fecha_creacion: notification.fecha_creacion,
    };
  }

  private toCents(value: number): number {
    return Math.round(value * 100);
  }

  private centsToAmount(value: number): number {
    return Number((value / 100).toFixed(2));
  }

  private async ensureSchemaReady(): Promise<void> {
    if (!this.ensureSchemaPromise) {
      this.ensureSchemaPromise = this.createSchemaIfNeeded().catch((error) => {
        this.ensureSchemaPromise = null;
        throw error;
      });
    }

    await this.ensureSchemaPromise;
  }

  private async createSchemaIfNeeded(): Promise<void> {
    await this.dataSource.query(`
      CREATE TABLE IF NOT EXISTS notificaciones (
        id_notificacion SERIAL PRIMARY KEY,
        id_usuario_destino INTEGER NOT NULL,
        id_usuario_origen INTEGER NULL,
        id_transaccion INTEGER NULL,
        tipo VARCHAR(50) NOT NULL,
        titulo VARCHAR(160) NOT NULL,
        mensaje VARCHAR(500) NOT NULL,
        leida BOOLEAN NOT NULL DEFAULT FALSE,
        fecha_leida TIMESTAMP NULL,
        fecha_creacion TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `);

    await this.dataSource.query(`
      CREATE INDEX IF NOT EXISTS idx_notificaciones_usuario_fecha
      ON notificaciones (id_usuario_destino, fecha_creacion DESC, id_notificacion DESC)
    `);

    await this.dataSource.query(`
      CREATE INDEX IF NOT EXISTS idx_notificaciones_usuario_leida
      ON notificaciones (id_usuario_destino, leida)
    `);
  }

  private getLocalDateKey(offsetDays = 0): string {
    const currentDate = new Date();
    currentDate.setDate(currentDate.getDate() + offsetDays);
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: NotificacionesService.BUSINESS_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });

    return formatter.format(currentDate);
  }
}
