import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

export type CalculoInteresesOrigen = 'manual' | 'scheduler';

export interface CalculoInteresesDetalleItem {
  id_transaccion: number;
  id_participante: number;
  descripcion: string | null;
  participante: string;
  es_titular: boolean;
  interes_generado: number;
  saldo_pendiente: number;
  intereses_a_la_fecha: number;
}

export interface CalculoInteresesResult {
  fecha_calculo: string;
  origen: CalculoInteresesOrigen;
  registros_procesados: number;
  total_intereses_generados: number;
  detalle: CalculoInteresesDetalleItem[];
}

type CalculoInteresesDetalleGenerado = Pick<
  CalculoInteresesDetalleItem,
  'id_transaccion' | 'id_participante' | 'descripcion' | 'participante' | 'interes_generado'
>;

type RawCalculoInteresesRow = {
  fecha_calculo: string;
  registros_procesados: string | number;
  total_intereses_generados: string | number | null;
  detalle: CalculoInteresesDetalleGenerado[] | null;
};

@Injectable()
export class InteresesService {
  private static readonly BUSINESS_TIME_ZONE = 'America/El_Salvador';

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async calculateDailyIntereses(
    origen: CalculoInteresesOrigen = 'manual',
    idUsuario: number | null = null,
  ): Promise<CalculoInteresesResult> {
    return this.dataSource.transaction(async (manager) => {
      const calculationSummary = await this.calculateDetalleIntereses(manager);

      await this.clearInteresesCuotasPagadas(manager);
      await this.syncTransaccionesIntereses(manager);

      const detalleConSaldos = await this.enrichDetalleConSaldos(
        manager,
        calculationSummary.detalle,
      );

      if (idUsuario === null) {
        return {
          fecha_calculo: calculationSummary.fecha_calculo,
          origen,
          registros_procesados: calculationSummary.registros_procesados,
          total_intereses_generados: calculationSummary.total_intereses_generados,
          detalle: detalleConSaldos,
        };
      }

      // El calculo se aplica a todos, pero el detalle solo muestra lo que
      // corresponde al usuario: sus transacciones y las cuotas enviadas a el.
      const detalle = await this.scopeDetalleAlUsuario(
        manager,
        detalleConSaldos,
        idUsuario,
      );
      const totalIntereses = detalle.reduce(
        (acc, item) => acc + item.interes_generado,
        0,
      );

      return {
        fecha_calculo: calculationSummary.fecha_calculo,
        origen,
        registros_procesados: new Set(detalle.map((item) => item.id_transaccion)).size,
        total_intereses_generados: Math.round(totalIntereses * 100) / 100,
        detalle,
      };
    });
  }

  private async scopeDetalleAlUsuario(
    manager: EntityManager,
    detalle: CalculoInteresesDetalleItem[],
    idUsuario: number,
  ): Promise<CalculoInteresesDetalleItem[]> {
    if (detalle.length === 0) {
      return [];
    }

    const [usuario] = await manager.query(
      `
        SELECT COALESCE(NULLIF(TRIM(nombre_completo), ''), username) AS nombre
        FROM usuarios
        WHERE id_usuario = $1
      `,
      [idUsuario],
    );
    const etiquetaTitular = `${usuario?.nombre ?? 'Titular'} (Titular)`;

    const rows = await manager.query(
      `
        SELECT
          dt.id_transaccion,
          dt.id_participante,
          MAX(t.id_usuario) AS id_usuario_propietario,
          BOOL_OR(dt.id_tipo_transaccion = 1) AS es_titular,
          BOOL_OR(
            dt.id_usuario_relacionado = $3
            OR part.id_usuario_cuenta = $3
          ) AS enviado_al_usuario
        FROM detalle_transacciones dt
        INNER JOIN transacciones t
          ON t.id_transaccion = dt.id_transaccion
        LEFT JOIN participantes part
          ON part.id_participante = dt.id_participante
        INNER JOIN unnest($1::int[], $2::int[]) AS objetivo(id_transaccion, id_participante)
          ON objetivo.id_transaccion = dt.id_transaccion
          AND objetivo.id_participante = dt.id_participante
        GROUP BY dt.id_transaccion, dt.id_participante
      `,
      [
        detalle.map((item) => item.id_transaccion),
        detalle.map((item) => item.id_participante),
        idUsuario,
      ],
    );

    const infoPorParticipante = new Map<
      string,
      { esPropietario: boolean; esTitular: boolean; enviadoAlUsuario: boolean }
    >(
      rows.map(
        (row: {
          id_transaccion: number;
          id_participante: number;
          id_usuario_propietario: number;
          es_titular: boolean;
          enviado_al_usuario: boolean | null;
        }) => [
          `${Number(row.id_transaccion)}-${Number(row.id_participante)}`,
          {
            esPropietario: Number(row.id_usuario_propietario) === idUsuario,
            esTitular: Boolean(row.es_titular),
            enviadoAlUsuario: Boolean(row.enviado_al_usuario),
          },
        ],
      ),
    );

    return detalle.flatMap((item): CalculoInteresesDetalleItem[] => {
      const info = infoPorParticipante.get(
        `${item.id_transaccion}-${item.id_participante}`,
      );

      if (!info) {
        return [];
      }

      // Cuotas del titular en sus transacciones o cuotas que otros le enviaron.
      if ((info.esPropietario && info.esTitular) || info.enviadoAlUsuario) {
        return [{ ...item, participante: etiquetaTitular, es_titular: true }];
      }

      if (info.esPropietario) {
        return [{ ...item, es_titular: false }];
      }

      return [];
    });
  }

  private async enrichDetalleConSaldos(
    manager: EntityManager,
    detalle: CalculoInteresesDetalleGenerado[],
  ): Promise<CalculoInteresesDetalleItem[]> {
    if (detalle.length === 0) {
      return [];
    }

    const idsTransaccion = detalle.map((item) => item.id_transaccion);
    const idsParticipante = detalle.map((item) => item.id_participante);
    const rows = await manager.query(
      `
        SELECT
          dt.id_transaccion,
          dt.id_participante,
          COALESCE(SUM(
            CASE
              WHEN UPPER(COALESCE(ec.nombre_estado, '')) <> 'ANULADO'
              THEN GREATEST(
                COALESCE(dt.monto, 0)::numeric - COALESCE(dt.monto_pagado, 0)::numeric,
                0
              )
              ELSE 0
            END
          ), 0)::numeric(12, 2) AS saldo_pendiente,
          COALESCE(SUM(COALESCE(dt.interes_pendiente, 0)::numeric), 0)::numeric(12, 2) AS intereses
        FROM detalle_transacciones dt
        INNER JOIN unnest($1::int[], $2::int[]) AS objetivo(id_transaccion, id_participante)
          ON objetivo.id_transaccion = dt.id_transaccion
          AND objetivo.id_participante = dt.id_participante
        LEFT JOIN estados_transaccion ec
          ON ec.id_estado = dt.id_estado
        GROUP BY dt.id_transaccion, dt.id_participante
      `,
      [idsTransaccion, idsParticipante],
    );

    const buildKey = (idTransaccion: number, idParticipante: number) =>
      `${idTransaccion}-${idParticipante}`;
    const saldosPorParticipante = new Map<
      string,
      { saldo_pendiente: number; intereses: number }
    >(
      rows.map(
        (row: {
          id_transaccion: number;
          id_participante: number;
          saldo_pendiente: string;
          intereses: string;
        }) => [
          buildKey(Number(row.id_transaccion), Number(row.id_participante)),
          {
            saldo_pendiente: Number(row.saldo_pendiente),
            intereses: Number(row.intereses),
          },
        ],
      ),
    );

    return detalle.map((item) => {
      const saldos = saldosPorParticipante.get(
        buildKey(item.id_transaccion, item.id_participante),
      );

      return {
        ...item,
        es_titular: item.participante === 'Titular',
        saldo_pendiente: saldos?.saldo_pendiente ?? 0,
        intereses_a_la_fecha: saldos?.intereses ?? item.interes_generado,
      };
    });
  }

  private async calculateDetalleIntereses(
    manager: EntityManager,
  ): Promise<{
    fecha_calculo: string;
    registros_procesados: number;
    total_intereses_generados: number;
    detalle: CalculoInteresesDetalleGenerado[];
  }> {
    const [result] = await manager.query(
      `
        WITH parametros AS (
          SELECT
            ((NOW() AT TIME ZONE $1)::date - INTERVAL '1 day')::date AS fecha_calculo,
            (NOW() AT TIME ZONE $1)::date AS fecha_actual
        ),
        detalles_base AS (
          SELECT
            dt.id,
            dt.id_transaccion,
            dt.id_participante,
            t.descripcion,
            CASE
              WHEN dt.id_tipo_transaccion = 1 THEN 'Titular'
              ELSE COALESCE(part.nombre_participante, '-')
            END AS participante,
            dt.fecha_inicio_interes,
            COALESCE(dt.dias_interes, 0) AS dias_interes_actual,
            COALESCE(dt.interes_acumulado, 0)::numeric AS interes_acumulado_actual,
            (
              (COALESCE(mp.tasa_anual, 0)::numeric / 100.0) / 365.0
            ) * GREATEST(
              COALESCE(dt.monto, 0)::numeric - COALESCE(dt.monto_pagado, 0)::numeric,
              0
            ) AS interes_diario_exacto
          FROM detalle_transacciones dt
          INNER JOIN transacciones t
            ON t.id_transaccion = dt.id_transaccion
          INNER JOIN categorias c
            ON c.id_categoria = t.id_categoria
          INNER JOIN estados_transaccion et
            ON et.id_estado = t.id_estado
          INNER JOIN estados_transaccion ec
            ON ec.id_estado = dt.id_estado
          LEFT JOIN estados_transaccion er
            ON er.id_estado = t.id_estado_registro
          INNER JOIN metodos_pago mp
            ON mp.id_metodo = dt.id_metodo_pago
          LEFT JOIN participantes part
            ON part.id_participante = dt.id_participante
          WHERE et.flag = 'T'
            AND UPPER(COALESCE(et.estado, '')) = 'ACTIVO'
            AND UPPER(COALESCE(et.nombre_estado, '')) <> 'ANULADO'
            AND UPPER(COALESCE(er.nombre_estado, '')) <> 'ANULADO'
            -- Solo cuotas pendientes: se excluyen las pagadas y las anuladas.
            AND ec.flag = 'T'
            AND UPPER(COALESCE(ec.nombre_estado, '')) IN ('PENDIENTE', 'PAGO PARCIAL')
            AND UPPER(COALESCE(c.nombre_categoria, '')) <> 'INGRESOS'
            AND COALESCE(mp.calcula_interes, false) = true
            AND COALESCE(mp.tasa_anual, 0) > 0
            AND dt.fecha_inicio_interes IS NOT NULL
            AND GREATEST(
              COALESCE(dt.monto, 0)::numeric - COALESCE(dt.monto_pagado, 0)::numeric,
              0
            ) > 0
        ),
        detalles_objetivo AS (
          SELECT
            db.id,
            db.id_transaccion,
            db.id_participante,
            db.descripcion,
            db.participante,
            CASE
              WHEN p.fecha_actual < db.fecha_inicio_interes
                OR p.fecha_calculo < db.fecha_inicio_interes
              THEN 0
              ELSE ((p.fecha_calculo - db.fecha_inicio_interes) + 1)
            END::int AS dias_a_calcular,
            CASE
              WHEN p.fecha_actual < db.fecha_inicio_interes
                OR p.fecha_calculo < db.fecha_inicio_interes
              THEN 0
              ELSE ((p.fecha_calculo - db.fecha_inicio_interes) + 1)
            END::int AS dias_interes,
            db.dias_interes_actual,
            ROUND(
              db.interes_diario_exacto * CASE
                WHEN p.fecha_actual < db.fecha_inicio_interes
                  OR p.fecha_calculo < db.fecha_inicio_interes
                THEN 0
                ELSE ((p.fecha_calculo - db.fecha_inicio_interes) + 1)
              END,
              2
            ) AS interes_acumulado_objetivo,
            GREATEST(
              ROUND(
                db.interes_diario_exacto * CASE
                  WHEN p.fecha_actual < db.fecha_inicio_interes
                    OR p.fecha_calculo < db.fecha_inicio_interes
                  THEN 0
                  ELSE ((p.fecha_calculo - db.fecha_inicio_interes) + 1)
                END,
                2
              ) - db.interes_acumulado_actual,
              0
            ) AS interes_generado_total
          FROM detalles_base db
          CROSS JOIN parametros p
        ),
        actualizados AS (
          UPDATE detalle_transacciones dt
          SET
            dias_interes = objetivo.dias_interes,
            interes_acumulado = objetivo.interes_acumulado_objetivo,
            fecha_ultimo_calculo =
              CASE
                WHEN objetivo.dias_interes > 0 THEN p.fecha_calculo
                ELSE dt.fecha_ultimo_calculo
              END,
            interes_pendiente = GREATEST(
              objetivo.interes_acumulado_objetivo - COALESCE(dt.interes_pagado, 0)::numeric,
              0
            )
          FROM detalles_objetivo objetivo
          CROSS JOIN parametros p
          WHERE dt.id = objetivo.id
            AND (
              COALESCE(dt.dias_interes, 0) <> objetivo.dias_interes
              OR COALESCE(dt.interes_acumulado, 0)::numeric <> objetivo.interes_acumulado_objetivo
              OR COALESCE(dt.interes_pendiente, 0)::numeric <> GREATEST(
                objetivo.interes_acumulado_objetivo - COALESCE(dt.interes_pagado, 0)::numeric,
                0
              )
            )
          RETURNING objetivo.id_transaccion, objetivo.id_participante, objetivo.descripcion, objetivo.participante, objetivo.interes_generado_total
        )
        SELECT
          p.fecha_calculo::text AS fecha_calculo,
          (SELECT COUNT(*) FROM actualizados a WHERE a.interes_generado_total > 0)::int AS registros_procesados,
          (SELECT COALESCE(SUM(a.interes_generado_total), 0) FROM actualizados a)::numeric(12, 2) AS total_intereses_generados,
          (
            SELECT COALESCE(json_agg(json_build_object(
              'id_transaccion', resumen.id_transaccion,
              'id_participante', resumen.id_participante,
              'descripcion', resumen.descripcion,
              'participante', resumen.participante,
              'interes_generado', resumen.interes_generado_total
            ) ORDER BY resumen.participante ASC, resumen.id_transaccion ASC), '[]'::json)
            FROM (
              SELECT
                a.id_transaccion,
                a.id_participante,
                a.descripcion,
                a.participante,
                SUM(a.interes_generado_total)::numeric(12, 2) AS interes_generado_total
              FROM actualizados a
              WHERE a.interes_generado_total > 0
              GROUP BY a.id_transaccion, a.id_participante, a.descripcion, a.participante
            ) resumen
          ) AS detalle
        FROM parametros p
      `,
      [InteresesService.BUSINESS_TIME_ZONE],
    );

    const summary = result as RawCalculoInteresesRow;

    return {
      fecha_calculo: summary?.fecha_calculo ?? this.getLocalDateKey(-1),
      registros_procesados: Number(summary?.registros_procesados ?? 0),
      total_intereses_generados: Number(summary?.total_intereses_generados ?? 0),
      detalle: (summary?.detalle ?? []).map((item) => ({
        id_transaccion: Number(item.id_transaccion),
        id_participante: Number(item.id_participante),
        descripcion: item.descripcion,
        participante: item.participante,
        interes_generado: Number(item.interes_generado),
      })),
    };
  }

  /**
   * Una cuota pagada no debe interes: descarta el pendiente que le haya quedado de
   * calculos anteriores y conserva solo el interes que realmente se pago.
   */
  private async clearInteresesCuotasPagadas(manager: EntityManager): Promise<void> {
    await manager.query(`
      UPDATE detalle_transacciones dt
      SET
        interes_acumulado = COALESCE(dt.interes_pagado, 0),
        interes_pendiente = 0
      FROM estados_transaccion ec
      WHERE ec.id_estado = dt.id_estado
        AND ec.flag = 'T'
        AND UPPER(COALESCE(ec.nombre_estado, '')) = 'PAGADO'
        AND COALESCE(dt.interes_pendiente, 0) <> 0
    `);
  }

  private async syncTransaccionesIntereses(manager: EntityManager): Promise<void> {
    await manager.query(`
      UPDATE transacciones t
      SET intereses = COALESCE(resumen.total_interes_pendiente, 0)
      FROM (
        SELECT
          dt.id_transaccion,
          COALESCE(SUM(COALESCE(dt.interes_pendiente, 0)::numeric) FILTER (WHERE ec.id_estado IS NOT NULL), 0)::numeric(12, 2) AS total_interes_pendiente
        FROM detalle_transacciones dt
        LEFT JOIN estados_transaccion ec
          ON ec.id_estado = dt.id_estado
          AND UPPER(COALESCE(ec.nombre_estado, '')) IN ('PENDIENTE', 'PAGO PARCIAL')
        GROUP BY dt.id_transaccion
      ) resumen
      WHERE t.id_transaccion = resumen.id_transaccion
    `);

    await manager.query(`
      UPDATE transacciones t
      SET intereses = 0
      WHERE NOT EXISTS (
        SELECT 1
        FROM detalle_transacciones dt
        WHERE dt.id_transaccion = t.id_transaccion
      )
    `);
  }

  private getLocalDateKey(offsetDays = 0): string {
    const currentDate = new Date();
    currentDate.setDate(currentDate.getDate() + offsetDays);
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: InteresesService.BUSINESS_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });

    return formatter.format(currentDate);
  }
}
