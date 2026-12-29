import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { DataSource, EntityManager } from 'typeorm';

import { buildReporteCierreAnual, ReporteCuotaEliminada } from './cierre-anual-reporte';
import { EjecutarCierreAnualDto } from './dto/ejecutar-cierre-anual.dto';

/** Estado de la cuota/transaccion anulada (estados_transaccion.id_estado). */
const ESTADO_TRANSACCION_ANULADA_ID = 2;
/** Estado de registro anulado (flag R). */
const ESTADO_REGISTRO_ANULADO_ID = 7;
/** detalle_transacciones.id_tipo_transaccion: 1 = cuota del titular. */
const DETALLE_TIPO_TRANSACCION_TITULAR_ID = 1;
/** transacciones.id_tipo_cuota: 2 = pago variable (puede seguir generando cuotas). */
const TIPO_CUOTA_VARIABLE_ID = 2;
/** usuarios.id_rol del administrador. */
const ADMIN_ROLE_ID = 1;

const ANIO_MINIMO = 2000;
const ANIO_MAXIMO = 2100;

/** Carpeta (relativa al proceso del API) donde se guarda copia de cada reporte. */
const CARPETA_REPORTES = join('reportes', 'cierre-anual');

/**
 * Fila del consolidado anual. Una fila por
 * anio + usuario + participante + tipo de transaccion + forma de pago.
 */
export interface ConsolidadoAnualItem {
  anio: number;
  id_usuario: number;
  /** Solo informativo (no se guarda en la tabla): dueno de la transaccion. */
  nombre_usuario: string | null;
  id_participante: number;
  nombre_participante: string | null;
  es_titular: boolean;
  id_usuario_relacionado: number | null;
  id_tipo_transaccion: number;
  nombre_tipo_transaccion: string | null;
  id_metodo_pago: number;
  nombre_metodo_pago: string | null;
  cantidad_transacciones: number;
  cantidad_cuotas: number;
  monto_gastado: number;
  monto_pagado: number;
  intereses_generados: number;
  intereses_pagados: number;
  total_pagado: number;
}

/** Conteo de transacciones distintas de un tipo (Debito o Credito). */
export interface TransaccionesPorTipo {
  id_tipo_transaccion: number;
  transacciones: number;
}

export interface TransaccionesPorFormaPago extends TransaccionesPorTipo {
  id_metodo_pago: number;
}

/** Como quedaria cada fila de la tabla consolidada despues del cierre. */
export type EstadoFilaProyeccion = 'nueva' | 'acumulada' | 'sin_cambios';

export interface ConsolidadoProyeccionItem extends ConsolidadoAnualItem {
  estado_fila: EstadoFilaProyeccion;
}

export interface CierreAnualPreview {
  anio: number;
  /** Usuarios con transacciones a cerrar. */
  usuarios: number;
  transacciones: number;
  cuotas: number;
  notificaciones: number;
  /** Lo que aportaria este cierre (solo transacciones candidatas). */
  resumen: ConsolidadoAnualItem[];
  /**
   * Transacciones distintas por forma de pago y tipo (para subtotales): una transaccion
   * repartida entre varios participantes aparece en varias filas del resumen.
   */
  transacciones_por_forma_pago: TransaccionesPorFormaPago[];
  /** Transacciones distintas por tipo: Debito y Credito nunca se suman entre si. */
  transacciones_por_tipo: TransaccionesPorTipo[];
  /** Como quedaria la tabla consolidado_anual_participantes para el anio. */
  proyeccion: ConsolidadoProyeccionItem[];
}

export interface CierreAnualResultado {
  anio: number;
  usuarios: number;
  transacciones_eliminadas: number;
  cuotas_eliminadas: number;
  notificaciones_eliminadas: number;
  /** Filas que aporto este cierre. */
  resumen: ConsolidadoAnualItem[];
  /** Consolidado completo del anio despues del cierre. */
  consolidado: ConsolidadoAnualItem[];
  reporte: {
    nombre_archivo: string;
    contenido: string;
    /** Copia guardada en el servidor (null si no se pudo escribir). */
    ruta_servidor: string | null;
  };
}

/**
 * Reporte anual de un usuario (o de todos, para el administrador): mismo calculo que la vista previa del cierre,
 * pero solo de sus transacciones y sin proyeccion ni borrado.
 */
export interface ReporteAnual {
  anio: number;
  /** Usuario mostrado (null = todos, solo administrador). */
  id_usuario_filtro: number | null;
  /** Usuarios que el administrador puede elegir; vacio para los demas roles. */
  usuarios: { id_usuario: number; nombre: string }[];
  /** Catalogo de participantes del usuario mostrado (nombre y quien es titular). */
  participantes: ParticipanteReporte[];
  transacciones: number;
  cuotas: number;
  resumen: ConsolidadoAnualItem[];
  transacciones_por_forma_pago: TransaccionesPorFormaPago[];
  transacciones_por_tipo: TransaccionesPorTipo[];
  /**
   * Transacciones distintas por participante y tipo: una transaccion con cuotas en varias
   * formas de pago aparece en varias filas del resumen.
   */
  transacciones_por_participante: {
    id_usuario: number;
    id_participante: number;
    id_tipo_transaccion: number;
    transacciones: number;
  }[];
  /** Lo ya consolidado de este usuario en cierres anteriores del anio. */
  consolidado: ConsolidadoAnualItem[];
}

export interface ParticipanteReporte {
  id_participante: number;
  nombre_participante: string | null;
  id_usuario: number;
  nombre_usuario: string | null;
  es_titular: boolean;
}

/** Fila del consolidado a la que pertenece un detalle. */
export interface ConsolidadoFilaFiltro {
  id_usuario: number;
  id_participante: number;
  id_tipo_transaccion: number;
  id_metodo_pago: number;
}

/** Cuota que forma parte de una fila del consolidado. */
export interface CierreAnualDetalleItem {
  id_transaccion: number;
  id_detalle: number;
  fecha: string;
  descripcion: string | null;
  comentario: string | null;
  nombre_categoria: string | null;
  numero_cuota: number;
  total_cuotas: number;
  fecha_pago: string | null;
  nombre_estado: string | null;
  monto: number;
  monto_pagado: number;
  intereses_generados: number;
  intereses_pagados: number;
  total_pagado: number;
}

type RawRow = Record<string, unknown>;
type Executor = Pick<DataSource | EntityManager, 'query'>;

/**
 * Filtro de transacciones candidatas al cierre anual (todos los usuarios).
 * Parametros: $1 = anio, $2 = id_estado PAGADO.
 *
 * - Fecha dentro del anio.
 * - Transaccion en estado PAGADO y con el registro no anulado.
 * - Al menos una cuota activa y todas las cuotas activas en estado PAGADO. Solo se
 *   mira el estado: no se valida que los montos pagados o los intereses cuadren.
 * - Pagos variables que aun tengan cuotas programadas a futuro quedan fuera.
 */
const candidatasCte = (filtroUsuario = ''): string => `
  candidatas AS (
    SELECT t.id_transaccion
    FROM transacciones t
    WHERE t.fecha >= make_date($1::int, 1, 1)${filtroUsuario}
      AND t.fecha <  make_date($1::int + 1, 1, 1)
      AND t.id_estado = $2
      AND COALESCE(t.id_estado_registro, 0) <> ${ESTADO_REGISTRO_ANULADO_ID}
      AND EXISTS (
        SELECT 1
        FROM detalle_transacciones d
        WHERE d.id_transaccion = t.id_transaccion
          AND d.id_estado <> ${ESTADO_TRANSACCION_ANULADA_ID}
      )
      AND NOT EXISTS (
        SELECT 1
        FROM detalle_transacciones d
        WHERE d.id_transaccion = t.id_transaccion
          AND d.id_estado <> ${ESTADO_TRANSACCION_ANULADA_ID}
          AND d.id_estado <> $2
      )
      AND NOT (
        t.id_tipo_cuota = ${TIPO_CUOTA_VARIABLE_ID}
        AND EXISTS (
          SELECT 1
          FROM detalle_transacciones d
          WHERE d.id_transaccion = t.id_transaccion
            AND d.id_estado <> ${ESTADO_TRANSACCION_ANULADA_ID}
            AND d.fecha_programada > CURRENT_DATE
        )
      )
  )
`;

/**
 * Agrupacion que se guarda en consolidado_anual_participantes.
 * `origen` define las tablas t (transaccion) y d (cuota). Usa $1 = anio.
 * La vista previa y el cierre usan exactamente la misma consulta.
 */
const CANDIDATAS_CTE = candidatasCte();

/**
 * Reporte anual: las cuotas del anio (pagadas o no) de transacciones no anuladas, mas
 * los ciclos ya pagados que estan en historial_transacciones. El anio de una cuota es el
 * de su fecha de pago o, si no se ha pagado, el de su fecha programada (ver
 * ORIGEN_REPORTE): las cuotas de otros anios no entran. "Gastado" suma esas cuotas y "Capital pagado" solo lo efectivamente pagado. `clave` une cada cuota con
 * su transaccion o con su ciclo del historial. Las cuotas visibles para el usuario se
 * filtran con CUOTA_VISIBLE_USUARIO. Parametros: $1 = anio, $2 = id_usuario (NULL = todos).
 */
const REPORTE_USUARIO_CTE = `
  transacciones_reporte AS (
    SELECT
      'T' || t.id_transaccion AS clave,
      t.id_transaccion, t.id_usuario, t.fecha, t.descripcion, t.comentario,
      t.id_categoria, t.id_tipo_transaccion
    FROM transacciones t
    WHERE t.id_estado <> ${ESTADO_TRANSACCION_ANULADA_ID}
      AND COALESCE(t.id_estado_registro, 0) <> ${ESTADO_REGISTRO_ANULADO_ID}
    UNION ALL
    SELECT DISTINCT
      'H' || h.id_transaccion || '-' || h.ciclo,
      h.id_transaccion, h.id_usuario, h.fecha, h.descripcion, h.comentario,
      h.id_categoria, h.id_tipo_transaccion
    FROM historial_transacciones h
  ),
  detalle_reporte AS (
    SELECT
      'T' || d.id_transaccion AS clave,
      d.id, d.id_participante, d.id_usuario_relacionado, d.id_tipo_transaccion,
      d.id_metodo_pago, d.id_estado, d.numero_cuota, d.total_cuotas, d.fecha_pago,
      d.monto, d.monto_pagado, d.interes_acumulado, d.interes_pagado,
      COALESCE(d.fecha_pago, d.fecha_programada) AS fecha_cuota
    FROM detalle_transacciones d
    UNION ALL
    SELECT
      'H' || h.id_transaccion || '-' || h.ciclo,
      -h.id_historial, h.id_participante, h.id_usuario_relacionado, h.id_tipo_detalle,
      h.id_metodo_pago, h.id_estado, h.numero_cuota, h.total_cuotas, h.fecha_pago,
      h.monto, h.monto_pagado, h.interes_acumulado, h.interes_pagado,
      COALESCE(h.fecha_pago, h.fecha_programada)
    FROM historial_transacciones h
  )
`;

/** Tablas `t` y `d` de cada consulta: datos vivos (cierre) o con historial (reporte). */
const origenCierre = (fuente: string): string => `
  ${fuente} c
  JOIN transacciones t          ON t.id_transaccion = c.id_transaccion
  JOIN detalle_transacciones d  ON d.id_transaccion = t.id_transaccion
`;
const ORIGEN_REPORTE = `
  transacciones_reporte t
  JOIN detalle_reporte d        ON d.clave = t.clave
    AND COALESCE(d.fecha_cuota, t.fecha) >= make_date($1::int, 1, 1)
    AND COALESCE(d.fecha_cuota, t.fecha) <  make_date($1::int + 1, 1, 1)
`;

/**
 * Cuotas que el usuario $2 puede ver: todas las de sus transacciones y, de las
 * transacciones de otros, solo las que le compartieron (no las de terceros).
 * Con $2 = NULL (administrador) son visibles las de todos los usuarios.
 */
const CUOTA_VISIBLE_USUARIO = `($2::int IS NULL OR t.id_usuario = $2::int OR d.id_usuario_relacionado = $2::int)`;

const resumenSql = (origen: string, filtroCuota = ''): string => `
  SELECT
    $1::int                                               AS anio,
    t.id_usuario,
    MAX(COALESCE(NULLIF(TRIM(u.nombre_completo), ''), u.username)) AS nombre_usuario,
    d.id_participante,
    MAX(p.nombre_participante)                            AS nombre_participante,
    BOOL_OR(d.id_tipo_transaccion = ${DETALLE_TIPO_TRANSACCION_TITULAR_ID}) AS es_titular,
    MAX(d.id_usuario_relacionado)                         AS id_usuario_relacionado,
    t.id_tipo_transaccion,
    MAX(tt.nombre)                                        AS nombre_tipo_transaccion,
    d.id_metodo_pago,
    MAX(mp.nombre_metodo)                                 AS nombre_metodo_pago,
    COUNT(DISTINCT t.id_transaccion)::int                 AS cantidad_transacciones,
    COUNT(*)::int                                         AS cantidad_cuotas,
    SUM(COALESCE(d.monto, 0))                             AS monto_gastado,
    SUM(COALESCE(d.monto_pagado, 0))                      AS monto_pagado,
    SUM(COALESCE(d.interes_acumulado, 0))                 AS intereses_generados,
    SUM(COALESCE(d.interes_pagado, 0))                    AS intereses_pagados,
    SUM(COALESCE(d.monto_pagado, 0) + COALESCE(d.interes_pagado, 0)) AS total_pagado
  FROM ${origen}
  LEFT JOIN participantes p     ON p.id_participante = d.id_participante
  LEFT JOIN metodos_pago mp     ON mp.id_metodo = d.id_metodo_pago
  LEFT JOIN tipo_transaccion tt ON tt.id_tipo = t.id_tipo_transaccion
  LEFT JOIN usuarios u          ON u.id_usuario = t.id_usuario
  WHERE d.id_estado <> ${ESTADO_TRANSACCION_ANULADA_ID}${filtroCuota ? ` AND ${filtroCuota}` : ''}
  GROUP BY t.id_usuario, d.id_participante, t.id_tipo_transaccion, d.id_metodo_pago
`;

@Injectable()
export class CierreAnualService implements OnModuleInit {
  private readonly logger = new Logger(CierreAnualService.name);
  private ensureSchemaPromise: Promise<void> | null = null;

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.ensureSchemaReady();
    } catch (error) {
      // No se bloquea el arranque: se reintenta en la siguiente consulta.
      this.logger.error('No se pudo preparar la tabla consolidado_anual_participantes', error);
    }
  }

  /**
   * Vista previa del cierre anual: no modifica datos.
   * Devuelve lo que se consolidaria y como quedaria la tabla consolidada
   * al sumar lo nuevo con lo existente.
   */
  async preview(anio: number, idUsuarioSesion: number): Promise<CierreAnualPreview> {
    this.validateAnio(anio);
    await this.assertAdmin(idUsuarioSesion);
    await this.ensureSchemaReady();

    const idEstadoPagado = await this.findEstadoPagadoId();
    const params = [anio, idEstadoPagado];

    const [conteoRows, resumenRows, porMetodoRows, porTipoRows, existentes] = await Promise.all([
      this.dataSource.query(
        `WITH ${CANDIDATAS_CTE} ${this.conteoSql('candidatas')}`,
        params,
      ) as Promise<RawRow[]>,
      this.dataSource.query(
        `WITH ${CANDIDATAS_CTE} ${resumenSql(origenCierre('candidatas'))}`,
        params,
      ) as Promise<RawRow[]>,
      this.dataSource.query(
        `
        WITH ${CANDIDATAS_CTE}
        SELECT d.id_metodo_pago, t.id_tipo_transaccion,
               COUNT(DISTINCT t.id_transaccion)::int AS transacciones
        FROM ${origenCierre('candidatas')}
        WHERE d.id_estado <> ${ESTADO_TRANSACCION_ANULADA_ID}
        GROUP BY d.id_metodo_pago, t.id_tipo_transaccion
        `,
        params,
      ) as Promise<RawRow[]>,
      this.dataSource.query(
        `
        WITH ${CANDIDATAS_CTE}
        SELECT t.id_tipo_transaccion, COUNT(DISTINCT t.id_transaccion)::int AS transacciones
        FROM ${origenCierre('candidatas')}
        WHERE d.id_estado <> ${ESTADO_TRANSACCION_ANULADA_ID}
        GROUP BY t.id_tipo_transaccion
        `,
        params,
      ) as Promise<RawRow[]>,
      this.findConsolidadoRows(this.dataSource, anio),
    ]);

    const conteo = conteoRows[0] ?? {};
    const resumen = this.sortItems(resumenRows.map((row) => this.mapItem(row)));

    return {
      anio,
      usuarios: this.toInt(conteo.usuarios),
      transacciones: this.toInt(conteo.transacciones),
      cuotas: this.toInt(conteo.cuotas),
      notificaciones: this.toInt(conteo.notificaciones),
      resumen,
      transacciones_por_forma_pago: porMetodoRows.map((row) => ({
        id_metodo_pago: this.toInt(row.id_metodo_pago),
        id_tipo_transaccion: this.toInt(row.id_tipo_transaccion),
        transacciones: this.toInt(row.transacciones),
      })),
      transacciones_por_tipo: porTipoRows.map((row) => ({
        id_tipo_transaccion: this.toInt(row.id_tipo_transaccion),
        transacciones: this.toInt(row.transacciones),
      })),
      proyeccion: this.buildProyeccion(existentes, resumen),
    };
  }

  /**
   * Ejecuta el cierre anual: guarda el consolidado y BORRA las transacciones
   * candidatas con sus cuotas y notificaciones. Todo ocurre en una sola
   * transaccion de base de datos: si algo falla no se guarda ni se borra nada.
   */
  async ejecutar(
    dto: EjecutarCierreAnualDto,
    idUsuarioSesion: number,
  ): Promise<CierreAnualResultado> {
    const anio = dto.anio;
    this.validateAnio(anio);
    const ejecutadoPor = await this.assertAdmin(idUsuarioSesion);
    await this.ensureSchemaReady();

    const idEstadoPagado = await this.findEstadoPagadoId();
    const fechaEjecucion = new Date();

    const resultado = await this.dataSource.transaction(async (manager) => {
      // 1) Bloquear las transacciones del anio para que nadie las modifique durante el cierre.
      await manager.query(
        `
        SELECT t.id_transaccion
        FROM transacciones t
        WHERE t.fecha >= make_date($1::int, 1, 1)
          AND t.fecha <  make_date($1::int + 1, 1, 1)
        FOR UPDATE
        `,
        [anio],
      );

      // 2) Congelar las candidatas en una tabla temporal.
      await manager.query(`DROP TABLE IF EXISTS tmp_cierre_anual`);
      await manager.query(`
        CREATE TEMP TABLE tmp_cierre_anual (
          id_transaccion INTEGER PRIMARY KEY
        ) ON COMMIT DROP
      `);
      await manager.query(
        `
        INSERT INTO tmp_cierre_anual (id_transaccion)
        WITH ${CANDIDATAS_CTE}
        SELECT id_transaccion FROM candidatas
        `,
        [anio, idEstadoPagado],
      );

      // 3) Validar contra lo que el administrador reviso en la vista previa.
      const conteo = ((await manager.query(this.conteoSql('tmp_cierre_anual'))) as RawRow[])[0] ?? {};
      const transacciones = this.toInt(conteo.transacciones);
      const cuotas = this.toInt(conteo.cuotas);

      if (transacciones === 0) {
        throw new BadRequestException(
          `No hay transacciones del ${anio} totalmente pagadas para cerrar`,
        );
      }

      if (
        transacciones !== dto.transacciones_esperadas ||
        cuotas !== dto.cuotas_esperadas
      ) {
        throw new ConflictException(
          `Los datos cambiaron desde la vista previa (ahora son ${transacciones} transacciones ` +
            `y ${cuotas} cuotas). Vuelve a generar la vista previa antes de cerrar.`,
        );
      }

      // 4) Datos para el reporte, antes de borrar.
      const resumen = this.sortItems(
        ((await manager.query(resumenSql(origenCierre('tmp_cierre_anual')), [anio])) as RawRow[]).map((row) =>
          this.mapItem(row),
        ),
      );
      const cuotasEliminadas = (
        (await manager.query(this.reporteDetalleSql())) as RawRow[]
      ).map((row) => this.mapCuotaReporte(row));

      // 5) Guardar el consolidado (suma si la fila ya existia).
      await manager.query(
        `
        INSERT INTO consolidado_anual_participantes (
          anio, id_usuario, id_participante, nombre_participante, es_titular,
          id_usuario_relacionado, id_tipo_transaccion, nombre_tipo_transaccion,
          id_metodo_pago, nombre_metodo_pago, cantidad_transacciones, cantidad_cuotas,
          monto_gastado, monto_pagado, intereses_generados, intereses_pagados, total_pagado
        )
        SELECT
          r.anio, r.id_usuario, r.id_participante, r.nombre_participante, r.es_titular,
          r.id_usuario_relacionado, r.id_tipo_transaccion, r.nombre_tipo_transaccion,
          r.id_metodo_pago, r.nombre_metodo_pago, r.cantidad_transacciones, r.cantidad_cuotas,
          r.monto_gastado, r.monto_pagado, r.intereses_generados, r.intereses_pagados, r.total_pagado
        FROM (${resumenSql(origenCierre('tmp_cierre_anual'))}) r
        ON CONFLICT (anio, id_usuario, id_participante, id_tipo_transaccion, id_metodo_pago)
        DO UPDATE SET
          cantidad_transacciones = consolidado_anual_participantes.cantidad_transacciones + EXCLUDED.cantidad_transacciones,
          cantidad_cuotas        = consolidado_anual_participantes.cantidad_cuotas        + EXCLUDED.cantidad_cuotas,
          monto_gastado          = consolidado_anual_participantes.monto_gastado          + EXCLUDED.monto_gastado,
          monto_pagado           = consolidado_anual_participantes.monto_pagado           + EXCLUDED.monto_pagado,
          intereses_generados    = consolidado_anual_participantes.intereses_generados    + EXCLUDED.intereses_generados,
          intereses_pagados      = consolidado_anual_participantes.intereses_pagados      + EXCLUDED.intereses_pagados,
          total_pagado           = consolidado_anual_participantes.total_pagado           + EXCLUDED.total_pagado,
          nombre_participante    = COALESCE(EXCLUDED.nombre_participante, consolidado_anual_participantes.nombre_participante),
          nombre_metodo_pago     = COALESCE(EXCLUDED.nombre_metodo_pago, consolidado_anual_participantes.nombre_metodo_pago),
          fecha_actualizacion    = CURRENT_TIMESTAMP
        `,
        [anio],
      );

      // 6) Borrar: notificaciones, cuotas y transacciones.
      const notificacionesEliminadas = await this.deleteCount(
        manager,
        `DELETE FROM notificaciones n USING tmp_cierre_anual x
         WHERE n.id_transaccion = x.id_transaccion RETURNING 1`,
      );
      const cuotasBorradas = await this.deleteCount(
        manager,
        `DELETE FROM detalle_transacciones d USING tmp_cierre_anual x
         WHERE d.id_transaccion = x.id_transaccion RETURNING 1`,
      );
      const transaccionesBorradas = await this.deleteCount(
        manager,
        `DELETE FROM transacciones t USING tmp_cierre_anual x
         WHERE t.id_transaccion = x.id_transaccion RETURNING 1`,
      );

      if (transaccionesBorradas !== transacciones || cuotasBorradas !== cuotas) {
        throw new ConflictException(
          'El borrado no coincidio con lo esperado. Se revirtio el cierre y no se elimino nada.',
        );
      }

      const consolidado = await this.findConsolidadoRows(manager, anio);

      return {
        usuarios: this.toInt(conteo.usuarios),
        transacciones: transaccionesBorradas,
        cuotas: cuotasBorradas,
        notificaciones: notificacionesEliminadas,
        resumen,
        consolidado,
        cuotasEliminadas,
      };
    });

    // 7) Reporte en texto (tras el COMMIT): se devuelve al navegador y se guarda copia.
    const reporte = buildReporteCierreAnual({
      anio,
      fechaEjecucion,
      ejecutadoPor,
      usuarios: resultado.usuarios,
      transacciones: resultado.transacciones,
      cuotas: resultado.cuotas,
      notificaciones: resultado.notificaciones,
      resumen: resultado.resumen,
      cuotasEliminadas: resultado.cuotasEliminadas,
    });
    const rutaServidor = await this.guardarReporte(reporte.nombre_archivo, reporte.contenido);

    this.logger.warn(
      `Cierre anual ${anio} ejecutado por ${ejecutadoPor}: ${resultado.transacciones} transacciones, ` +
        `${resultado.cuotas} cuotas y ${resultado.notificaciones} notificaciones eliminadas`,
    );

    return {
      anio,
      usuarios: resultado.usuarios,
      transacciones_eliminadas: resultado.transacciones,
      cuotas_eliminadas: resultado.cuotas,
      notificaciones_eliminadas: resultado.notificaciones,
      resumen: resultado.resumen,
      consolidado: resultado.consolidado,
      reporte: { ...reporte, ruta_servidor: rutaServidor },
    };
  }

  /**
   * Detalle de una fila de la vista previa: las cuotas de las transacciones
   * candidatas que se sumarian en esa fila del consolidado.
   */
  async previewDetalle(
    anio: number,
    fila: ConsolidadoFilaFiltro,
    idUsuarioSesion: number,
  ): Promise<CierreAnualDetalleItem[]> {
    this.validateAnio(anio);
    await this.assertAdmin(idUsuarioSesion);

    return this.findDetalleRows(anio, fila);
  }

  /**
   * Reporte anual del usuario de la sesion (cualquier rol): todas sus
   * cuotas del anio (pagadas o pendientes), agrupadas igual que el cierre, mas lo que ya
   * tenga consolidado. Solo permite el anio actual y el anterior. No modifica datos.
   * El administrador ve a todos los usuarios o al que elija en idUsuarioFiltro.
   */
  async reporteAnual(
    anio: number,
    idUsuarioSesion: number,
    idUsuarioFiltro: number | null = null,
  ): Promise<ReporteAnual> {
    this.validateAnioReporte(anio);
    const { esAdmin, idUsuarioVisible } = await this.resolveVisibilidadReporte(
      idUsuarioSesion,
      idUsuarioFiltro,
    );
    await this.ensureSchemaReady();

    const params = [anio, idUsuarioVisible];

    const [
      conteoRows,
      resumenRows,
      porMetodoRows,
      porTipoRows,
      porParticipanteRows,
      consolidadoRows,
      usuarios,
      participantes,
    ] = await Promise.all([
      this.dataSource.query(
        `
        WITH ${REPORTE_USUARIO_CTE}
        SELECT
          COUNT(DISTINCT t.id_transaccion)::int AS transacciones,
          COUNT(*)::int                         AS cuotas
        FROM ${ORIGEN_REPORTE}
        WHERE d.id_estado <> ${ESTADO_TRANSACCION_ANULADA_ID}
          AND ${CUOTA_VISIBLE_USUARIO}
        `,
        params,
      ) as Promise<RawRow[]>,
      this.dataSource.query(
        `WITH ${REPORTE_USUARIO_CTE} ${resumenSql(ORIGEN_REPORTE, CUOTA_VISIBLE_USUARIO)}`,
        params,
      ) as Promise<RawRow[]>,
      this.dataSource.query(
        `
        WITH ${REPORTE_USUARIO_CTE}
        SELECT d.id_metodo_pago, t.id_tipo_transaccion,
               COUNT(DISTINCT t.id_transaccion)::int AS transacciones
        FROM ${ORIGEN_REPORTE}
        WHERE d.id_estado <> ${ESTADO_TRANSACCION_ANULADA_ID}
          AND ${CUOTA_VISIBLE_USUARIO}
        GROUP BY d.id_metodo_pago, t.id_tipo_transaccion
        `,
        params,
      ) as Promise<RawRow[]>,
      this.dataSource.query(
        `
        WITH ${REPORTE_USUARIO_CTE}
        SELECT t.id_tipo_transaccion, COUNT(DISTINCT t.id_transaccion)::int AS transacciones
        FROM ${ORIGEN_REPORTE}
        WHERE d.id_estado <> ${ESTADO_TRANSACCION_ANULADA_ID}
          AND ${CUOTA_VISIBLE_USUARIO}
        GROUP BY t.id_tipo_transaccion
        `,
        params,
      ) as Promise<RawRow[]>,
      this.dataSource.query(
        `
        WITH ${REPORTE_USUARIO_CTE}
        SELECT t.id_usuario, d.id_participante, t.id_tipo_transaccion,
               COUNT(DISTINCT t.id_transaccion)::int AS transacciones
        FROM ${ORIGEN_REPORTE}
        WHERE d.id_estado <> ${ESTADO_TRANSACCION_ANULADA_ID}
          AND ${CUOTA_VISIBLE_USUARIO}
        GROUP BY t.id_usuario, d.id_participante, t.id_tipo_transaccion
        `,
        params,
      ) as Promise<RawRow[]>,
      this.findConsolidadoRows(this.dataSource, anio, idUsuarioVisible),
      esAdmin ? this.findUsuarios() : Promise.resolve([]),
      this.findParticipantes(idUsuarioVisible),
    ]);

    const conteo = conteoRows[0] ?? {};

    return {
      anio,
      id_usuario_filtro: idUsuarioVisible,
      usuarios,
      participantes,
      transacciones: this.toInt(conteo.transacciones),
      cuotas: this.toInt(conteo.cuotas),
      resumen: this.sortItems(resumenRows.map((row) => this.mapItem(row))),
      transacciones_por_forma_pago: porMetodoRows.map((row) => ({
        id_metodo_pago: this.toInt(row.id_metodo_pago),
        id_tipo_transaccion: this.toInt(row.id_tipo_transaccion),
        transacciones: this.toInt(row.transacciones),
      })),
      transacciones_por_tipo: porTipoRows.map((row) => ({
        id_tipo_transaccion: this.toInt(row.id_tipo_transaccion),
        transacciones: this.toInt(row.transacciones),
      })),
      transacciones_por_participante: porParticipanteRows.map((row) => ({
        id_usuario: this.toInt(row.id_usuario),
        id_participante: this.toInt(row.id_participante),
        id_tipo_transaccion: this.toInt(row.id_tipo_transaccion),
        transacciones: this.toInt(row.transacciones),
      })),
      consolidado: consolidadoRows,
    };
  }

  /**
   * Detalle de una fila del reporte anual. `fila.id_usuario` es el dueno de la
   * transaccion (puede ser otro si se la compartieron), pero solo se devuelven
   * cuotas visibles para el usuario de la sesion (todas si es administrador).
   */
  async reporteAnualDetalle(
    anio: number,
    fila: ConsolidadoFilaFiltro,
    idUsuarioSesion: number,
    idUsuarioFiltro: number | null = null,
  ): Promise<CierreAnualDetalleItem[]> {
    this.validateAnioReporte(anio);
    const { idUsuarioVisible } = await this.resolveVisibilidadReporte(
      idUsuarioSesion,
      idUsuarioFiltro,
    );

    return this.findDetalleRows(anio, fila, { idUsuarioVisible });
  }

  /**
   * Alcance del reporte anual: el administrador ve a todos (null) o al usuario que
   * elija; los demas roles solo se ven a si mismos.
   */
  private async resolveVisibilidadReporte(
    idUsuarioSesion: number,
    idUsuarioFiltro: number | null,
  ): Promise<{ esAdmin: boolean; idUsuarioVisible: number | null }> {
    const { esAdmin } = await this.findRolUsuario(idUsuarioSesion);

    if (esAdmin) {
      return { esAdmin, idUsuarioVisible: idUsuarioFiltro };
    }

    if (idUsuarioFiltro !== null && idUsuarioFiltro !== idUsuarioSesion) {
      throw new ForbiddenException('Solo el administrador puede ver el reporte de otros usuarios');
    }

    return { esAdmin, idUsuarioVisible: idUsuarioSesion };
  }

  /** Misma regla que el catalogo de participantes (null = todos). */
  private async findParticipantes(idUsuario: number | null): Promise<ParticipanteReporte[]> {
    const rows = (await this.dataSource.query(
      `
      SELECT
        x.id_participante, x.nombre_participante, x.es_titular, x.id_usuario,
        COALESCE(NULLIF(TRIM(u.nombre_completo), ''), u.username) AS nombre_usuario
      FROM (
        SELECT
          p.id_participante, p.nombre_participante, p.es_titular,
          CASE WHEN p.es_titular THEN COALESCE(p.id_usuario_cuenta, p.id_usuario)
               ELSE p.id_usuario END AS id_usuario
        FROM participantes p
      ) x
      LEFT JOIN usuarios u ON u.id_usuario = x.id_usuario
      WHERE $1::int IS NULL OR x.id_usuario = $1::int
      ORDER BY x.id_participante
      `,
      [idUsuario],
    )) as RawRow[];

    return rows.map((row) => ({
      id_participante: this.toInt(row.id_participante),
      nombre_participante: this.toNullableString(row.nombre_participante),
      id_usuario: this.toInt(row.id_usuario),
      nombre_usuario: this.toNullableString(row.nombre_usuario),
      es_titular: row.es_titular === true,
    }));
  }

  private async findUsuarios(): Promise<{ id_usuario: number; nombre: string }[]> {
    const rows = (await this.dataSource.query(
      `
      SELECT id_usuario, COALESCE(NULLIF(TRIM(nombre_completo), ''), username) AS nombre
      FROM usuarios
      ORDER BY nombre, id_usuario
      `,
    )) as RawRow[];

    return rows.map((row) => ({
      id_usuario: this.toInt(row.id_usuario),
      nombre: this.toNullableString(row.nombre) ?? 'Usuario ' + this.toInt(row.id_usuario),
    }));
  }

  /**
   * Cuotas de una fila. Sin `reporte` (cierre anual) usa las candidatas
   * totalmente pagadas; con el (reporte anual) usa las cuotas del
   * anio y solo las cuotas visibles para ese usuario (null = todos).
   */
  private async findDetalleRows(
    anio: number,
    fila: ConsolidadoFilaFiltro,
    reporte: { idUsuarioVisible: number | null } | null = null,
  ): Promise<CierreAnualDetalleItem[]> {
    const esReporte = reporte !== null;
    const segundoParametro = reporte ? reporte.idUsuarioVisible : await this.findEstadoPagadoId();
    const rows = (await this.dataSource.query(
      `
      WITH ${esReporte ? REPORTE_USUARIO_CTE : CANDIDATAS_CTE}
      SELECT
        t.id_transaccion,
        d.id                                   AS id_detalle,
        TO_CHAR(t.fecha, 'YYYY-MM-DD')         AS fecha,
        t.descripcion,
        t.comentario,
        cat.nombre_categoria,
        d.numero_cuota,
        d.total_cuotas,
        TO_CHAR(d.fecha_pago, 'YYYY-MM-DD')    AS fecha_pago,
        et.nombre_estado,
        COALESCE(d.monto, 0)                   AS monto,
        COALESCE(d.monto_pagado, 0)            AS monto_pagado,
        COALESCE(d.interes_acumulado, 0)       AS intereses_generados,
        COALESCE(d.interes_pagado, 0)          AS intereses_pagados,
        COALESCE(d.monto_pagado, 0) + COALESCE(d.interes_pagado, 0) AS total_pagado
      FROM ${esReporte ? ORIGEN_REPORTE : origenCierre('candidatas')}
      LEFT JOIN categorias cat      ON cat.id_categoria = t.id_categoria
      LEFT JOIN estados_transaccion et ON et.id_estado = d.id_estado
      WHERE d.id_estado <> ${ESTADO_TRANSACCION_ANULADA_ID}
        AND t.id_usuario = $3
        AND d.id_participante = $4
        AND t.id_tipo_transaccion = $5
        AND d.id_metodo_pago = $6
        ${esReporte ? `AND ${CUOTA_VISIBLE_USUARIO}` : ''}
      ORDER BY t.fecha, t.id_transaccion, d.numero_cuota, d.id
      `,
      [
        anio,
        segundoParametro,
        fila.id_usuario,
        fila.id_participante,
        fila.id_tipo_transaccion,
        fila.id_metodo_pago,
      ],
    )) as RawRow[];

    return rows.map((row) => ({
      id_transaccion: this.toInt(row.id_transaccion),
      id_detalle: this.toInt(row.id_detalle),
      fecha: String(row.fecha ?? ''),
      descripcion: this.toNullableString(row.descripcion),
      comentario: this.toNullableString(row.comentario),
      nombre_categoria: this.toNullableString(row.nombre_categoria),
      numero_cuota: this.toInt(row.numero_cuota),
      total_cuotas: this.toInt(row.total_cuotas),
      fecha_pago: this.toNullableString(row.fecha_pago),
      nombre_estado: this.toNullableString(row.nombre_estado),
      monto: this.toAmount(row.monto),
      monto_pagado: this.toAmount(row.monto_pagado),
      intereses_generados: this.toAmount(row.intereses_generados),
      intereses_pagados: this.toAmount(row.intereses_pagados),
      total_pagado: this.toAmount(row.total_pagado),
    }));
  }

  /** Filas ya guardadas en consolidado_anual_participantes para el anio (todos los usuarios). */
  async findConsolidado(anio: number, idUsuarioSesion: number): Promise<ConsolidadoAnualItem[]> {
    this.validateAnio(anio);
    await this.assertAdmin(idUsuarioSesion);
    await this.ensureSchemaReady();

    return this.findConsolidadoRows(this.dataSource, anio);
  }

  private async findConsolidadoRows(
    executor: Executor,
    anio: number,
    idUsuario: number | null = null,
  ): Promise<ConsolidadoAnualItem[]> {
    const rows = (await executor.query(
      `
      SELECT
        c.anio, c.id_usuario,
        COALESCE(NULLIF(TRIM(u.nombre_completo), ''), u.username) AS nombre_usuario,
        c.id_participante, c.nombre_participante, c.es_titular,
        c.id_usuario_relacionado, c.id_tipo_transaccion, c.nombre_tipo_transaccion,
        c.id_metodo_pago, c.nombre_metodo_pago, c.cantidad_transacciones, c.cantidad_cuotas,
        c.monto_gastado, c.monto_pagado, c.intereses_generados, c.intereses_pagados, c.total_pagado
      FROM consolidado_anual_participantes c
      LEFT JOIN usuarios u ON u.id_usuario = c.id_usuario
      WHERE c.anio = $1
        AND ($2::int IS NULL OR c.id_usuario = $2::int OR c.id_usuario_relacionado = $2::int)
      `,
      [anio, idUsuario],
    )) as RawRow[];

    return this.sortItems(rows.map((row) => this.mapItem(row)));
  }

  /** Conteos sobre una fuente con columna id_transaccion (CTE o tabla temporal). */
  private conteoSql(fuente: string): string {
    return `
      SELECT
        (SELECT COUNT(DISTINCT t.id_usuario)
           FROM transacciones t
           JOIN ${fuente} c ON c.id_transaccion = t.id_transaccion)::int AS usuarios,
        (SELECT COUNT(*) FROM ${fuente})::int AS transacciones,
        (SELECT COUNT(*)
           FROM detalle_transacciones d
           JOIN ${fuente} c ON c.id_transaccion = d.id_transaccion)::int AS cuotas,
        (SELECT COUNT(*)
           FROM notificaciones n
           JOIN ${fuente} c ON c.id_transaccion = n.id_transaccion)::int AS notificaciones
    `;
  }

  /** Todas las cuotas (incluidas las anuladas) que el cierre va a borrar. */
  private reporteDetalleSql(): string {
    return `
      SELECT
        t.id_transaccion,
        TO_CHAR(t.fecha, 'YYYY-MM-DD')         AS fecha,
        t.id_usuario,
        COALESCE(NULLIF(TRIM(u.nombre_completo), ''), u.username) AS nombre_usuario,
        t.descripcion,
        t.comentario,
        t.monto                                AS monto_transaccion,
        t.id_tipo_transaccion,
        tt.nombre                              AS nombre_tipo_transaccion,
        cat.nombre_categoria,
        d.id                                   AS id_detalle,
        d.id_participante,
        p.nombre_participante,
        (d.id_tipo_transaccion = ${DETALLE_TIPO_TRANSACCION_TITULAR_ID}) AS es_titular,
        mp.nombre_metodo                       AS nombre_metodo_pago,
        d.numero_cuota,
        d.total_cuotas,
        TO_CHAR(d.fecha_pago, 'YYYY-MM-DD')    AS fecha_pago,
        COALESCE(d.monto, 0)                   AS monto,
        COALESCE(d.monto_pagado, 0)            AS monto_pagado,
        COALESCE(d.interes_pagado, 0)          AS intereses_pagados,
        COALESCE(d.monto_pagado, 0) + COALESCE(d.interes_pagado, 0) AS total_pagado,
        (d.id_estado = ${ESTADO_TRANSACCION_ANULADA_ID}) AS anulada,
        et.nombre_estado
      FROM tmp_cierre_anual x
      JOIN transacciones t          ON t.id_transaccion = x.id_transaccion
      JOIN detalle_transacciones d  ON d.id_transaccion = t.id_transaccion
      LEFT JOIN usuarios u          ON u.id_usuario = t.id_usuario
      LEFT JOIN participantes p     ON p.id_participante = d.id_participante
      LEFT JOIN metodos_pago mp     ON mp.id_metodo = d.id_metodo_pago
      LEFT JOIN tipo_transaccion tt ON tt.id_tipo = t.id_tipo_transaccion
      LEFT JOIN categorias cat      ON cat.id_categoria = t.id_categoria
      LEFT JOIN estados_transaccion et ON et.id_estado = d.id_estado
      ORDER BY t.fecha, t.id_transaccion, d.numero_cuota, d.id
    `;
  }

  private async deleteCount(manager: EntityManager, deleteSql: string): Promise<number> {
    const rows = (await manager.query(
      `WITH borradas AS (${deleteSql}) SELECT COUNT(*)::int AS total FROM borradas`,
    )) as RawRow[];

    return this.toInt(rows[0]?.total);
  }

  private async guardarReporte(nombreArchivo: string, contenido: string): Promise<string | null> {
    try {
      const carpeta = join(process.cwd(), CARPETA_REPORTES);
      await mkdir(carpeta, { recursive: true });
      const ruta = join(carpeta, nombreArchivo);
      await writeFile(ruta, contenido, 'utf8');
      return ruta;
    } catch (error) {
      // El cierre ya se confirmo: no fallar por no poder escribir la copia.
      this.logger.error('No se pudo guardar la copia del reporte de cierre anual', error);
      return null;
    }
  }

  /**
   * Replica en memoria el INSERT ... ON CONFLICT DO UPDATE del cierre:
   * si la fila ya existe se suman los montos, si no se crea.
   */
  private buildProyeccion(
    existentes: ConsolidadoAnualItem[],
    nuevos: ConsolidadoAnualItem[],
  ): ConsolidadoProyeccionItem[] {
    const filas = new Map<string, ConsolidadoProyeccionItem>();

    for (const item of existentes) {
      filas.set(this.itemKey(item), { ...item, estado_fila: 'sin_cambios' });
    }

    for (const item of nuevos) {
      const key = this.itemKey(item);
      const actual = filas.get(key);

      if (!actual) {
        filas.set(key, { ...item, estado_fila: 'nueva' });
        continue;
      }

      filas.set(key, {
        ...actual,
        nombre_participante: item.nombre_participante ?? actual.nombre_participante,
        nombre_metodo_pago: item.nombre_metodo_pago ?? actual.nombre_metodo_pago,
        cantidad_transacciones: actual.cantidad_transacciones + item.cantidad_transacciones,
        cantidad_cuotas: actual.cantidad_cuotas + item.cantidad_cuotas,
        monto_gastado: this.round(actual.monto_gastado + item.monto_gastado),
        monto_pagado: this.round(actual.monto_pagado + item.monto_pagado),
        intereses_generados: this.round(actual.intereses_generados + item.intereses_generados),
        intereses_pagados: this.round(actual.intereses_pagados + item.intereses_pagados),
        total_pagado: this.round(actual.total_pagado + item.total_pagado),
        estado_fila: 'acumulada',
      });
    }

    return this.sortItems([...filas.values()]);
  }

  /** El cierre anual es exclusivo del rol administrador. Devuelve el nombre del admin. */
  private async assertAdmin(idUsuario: number): Promise<string> {
    const { esAdmin, nombre } = await this.findRolUsuario(idUsuario);

    if (!esAdmin) {
      throw new ForbiddenException('Solo el administrador puede usar el cierre anual');
    }

    return `${nombre ?? 'Administrador'} (id ${idUsuario})`;
  }

  private async findRolUsuario(
    idUsuario: number,
  ): Promise<{ esAdmin: boolean; nombre: string | null }> {
    const rows = (await this.dataSource.query(
      `
      SELECT id_rol, COALESCE(NULLIF(TRIM(nombre_completo), ''), username) AS nombre
      FROM usuarios
      WHERE id_usuario = $1
      `,
      [idUsuario],
    )) as RawRow[];

    return {
      esAdmin: this.toInt(rows[0]?.id_rol) === ADMIN_ROLE_ID,
      nombre: this.toNullableString(rows[0]?.nombre),
    };
  }

  private async findEstadoPagadoId(): Promise<number> {
    const rows = (await this.dataSource.query(
      `
      SELECT id_estado
      FROM estados_transaccion
      WHERE flag = 'T'
        AND estado = 'ACTIVO'
        AND UPPER(TRIM(nombre_estado)) = 'PAGADO'
      ORDER BY id_estado
      LIMIT 1
      `,
    )) as RawRow[];

    const idEstado = this.toInt(rows[0]?.id_estado);

    if (!idEstado) {
      throw new NotFoundException('No existe un estado activo con flag T y nombre PAGADO');
    }

    return idEstado;
  }

  private async ensureSchemaReady(): Promise<void> {
    if (!this.ensureSchemaPromise) {
      this.ensureSchemaPromise = this.createSchema().catch((error) => {
        this.ensureSchemaPromise = null;
        throw error;
      });
    }

    await this.ensureSchemaPromise;
  }

  /** Mismo DDL que db/2026-12-09_consolidado_anual_participantes.sql. */
  private async createSchema(): Promise<void> {
    await this.dataSource.query(`
      CREATE TABLE IF NOT EXISTS consolidado_anual_participantes (
        id_consolidado          SERIAL PRIMARY KEY,
        anio                    INTEGER       NOT NULL,
        id_usuario              INTEGER       NOT NULL,
        id_participante         INTEGER       NOT NULL,
        nombre_participante     VARCHAR(150)  NULL,
        es_titular              BOOLEAN       NOT NULL DEFAULT FALSE,
        id_usuario_relacionado  INTEGER       NULL,
        id_tipo_transaccion     INTEGER       NOT NULL,
        nombre_tipo_transaccion VARCHAR(50)   NULL,
        id_metodo_pago          INTEGER       NOT NULL,
        nombre_metodo_pago      VARCHAR(100)  NULL,
        cantidad_transacciones  INTEGER       NOT NULL DEFAULT 0,
        cantidad_cuotas         INTEGER       NOT NULL DEFAULT 0,
        monto_gastado           NUMERIC(14,2) NOT NULL DEFAULT 0,
        monto_pagado            NUMERIC(14,2) NOT NULL DEFAULT 0,
        intereses_generados     NUMERIC(14,2) NOT NULL DEFAULT 0,
        intereses_pagados       NUMERIC(14,2) NOT NULL DEFAULT 0,
        total_pagado            NUMERIC(14,2) NOT NULL DEFAULT 0,
        fecha_creacion          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        fecha_actualizacion     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT uq_consolidado_anual_participantes
          UNIQUE (anio, id_usuario, id_participante, id_tipo_transaccion, id_metodo_pago)
      )
    `);

    await this.dataSource.query(`
      CREATE INDEX IF NOT EXISTS idx_consolidado_anual_usuario_anio
        ON consolidado_anual_participantes (id_usuario, anio)
    `);
  }

  private validateAnio(anio: number): void {
    if (!Number.isInteger(anio) || anio < ANIO_MINIMO || anio > ANIO_MAXIMO) {
      throw new BadRequestException(
        `El anio debe ser un entero entre ${ANIO_MINIMO} y ${ANIO_MAXIMO}`,
      );
    }
  }

  /** El reporte anual solo se consulta del anio actual y hasta 1 anio hacia atras. */
  private validateAnioReporte(anio: number): void {
    const anioActual = new Date().getFullYear();

    if (!Number.isInteger(anio) || anio < anioActual - 1 || anio > anioActual) {
      throw new BadRequestException(
        `El reporte anual solo esta disponible para ${anioActual - 1} y ${anioActual}`,
      );
    }
  }

  private mapItem(row: RawRow): ConsolidadoAnualItem {
    return {
      anio: this.toInt(row.anio),
      id_usuario: this.toInt(row.id_usuario),
      nombre_usuario: this.toNullableString(row.nombre_usuario),
      id_participante: this.toInt(row.id_participante),
      nombre_participante: this.toNullableString(row.nombre_participante),
      es_titular: row.es_titular === true,
      id_usuario_relacionado:
        row.id_usuario_relacionado === null || row.id_usuario_relacionado === undefined
          ? null
          : this.toInt(row.id_usuario_relacionado),
      id_tipo_transaccion: this.toInt(row.id_tipo_transaccion),
      nombre_tipo_transaccion: this.toNullableString(row.nombre_tipo_transaccion),
      id_metodo_pago: this.toInt(row.id_metodo_pago),
      nombre_metodo_pago: this.toNullableString(row.nombre_metodo_pago),
      cantidad_transacciones: this.toInt(row.cantidad_transacciones),
      cantidad_cuotas: this.toInt(row.cantidad_cuotas),
      monto_gastado: this.toAmount(row.monto_gastado),
      monto_pagado: this.toAmount(row.monto_pagado),
      intereses_generados: this.toAmount(row.intereses_generados),
      intereses_pagados: this.toAmount(row.intereses_pagados),
      total_pagado: this.toAmount(row.total_pagado),
    };
  }

  private mapCuotaReporte(row: RawRow): ReporteCuotaEliminada {
    return {
      id_transaccion: this.toInt(row.id_transaccion),
      fecha: String(row.fecha ?? ''),
      id_usuario: this.toInt(row.id_usuario),
      nombre_usuario: this.toNullableString(row.nombre_usuario),
      descripcion: this.toNullableString(row.descripcion),
      comentario: this.toNullableString(row.comentario),
      monto_transaccion: this.toAmount(row.monto_transaccion),
      id_tipo_transaccion: this.toInt(row.id_tipo_transaccion),
      nombre_tipo_transaccion: this.toNullableString(row.nombre_tipo_transaccion),
      nombre_categoria: this.toNullableString(row.nombre_categoria),
      id_detalle: this.toInt(row.id_detalle),
      id_participante: this.toInt(row.id_participante),
      nombre_participante: this.toNullableString(row.nombre_participante),
      es_titular: row.es_titular === true,
      nombre_metodo_pago: this.toNullableString(row.nombre_metodo_pago),
      numero_cuota: this.toInt(row.numero_cuota),
      total_cuotas: this.toInt(row.total_cuotas),
      fecha_pago: this.toNullableString(row.fecha_pago),
      monto: this.toAmount(row.monto),
      monto_pagado: this.toAmount(row.monto_pagado),
      intereses_pagados: this.toAmount(row.intereses_pagados),
      total_pagado: this.toAmount(row.total_pagado),
      anulada: row.anulada === true,
      nombre_estado: this.toNullableString(row.nombre_estado),
    };
  }

  private sortItems<T extends ConsolidadoAnualItem>(items: T[]): T[] {
    return [...items].sort((left, right) => {
      const porUsuario =
        (left.nombre_usuario ?? '').localeCompare(right.nombre_usuario ?? '') ||
        left.id_usuario - right.id_usuario;

      if (porUsuario !== 0) {
        return porUsuario;
      }

      if (left.es_titular !== right.es_titular) {
        return left.es_titular ? -1 : 1;
      }

      return (
        (left.nombre_participante ?? '').localeCompare(right.nombre_participante ?? '') ||
        (left.nombre_tipo_transaccion ?? '').localeCompare(right.nombre_tipo_transaccion ?? '') ||
        (left.nombre_metodo_pago ?? '').localeCompare(right.nombre_metodo_pago ?? '')
      );
    });
  }

  private itemKey(item: ConsolidadoAnualItem): string {
    return `${item.id_usuario}|${item.id_participante}|${item.id_tipo_transaccion}|${item.id_metodo_pago}`;
  }

  private toInt(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
  }

  private toAmount(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? this.round(parsed) : 0;
  }

  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }

  private toNullableString(value: unknown): string | null {
    return typeof value === 'string' && value.trim() ? value : null;
  }
}
