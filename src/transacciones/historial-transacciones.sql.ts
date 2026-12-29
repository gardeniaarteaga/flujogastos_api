/**
 * Historial de ciclos: cuando una transaccion totalmente pagada se renueva con
 * cuotas nuevas (mismo id), sus cuotas anteriores se mueven a esta tabla.
 * Una fila por cuota; los datos de la transaccion se repiten en cada fila del ciclo.
 *
 * id_transaccion NO tiene llave foranea a proposito: lo pagado se conserva aunque
 * la transaccion se elimine o se borre en el cierre anual.
 *
 * Mismo DDL que db/2026-12-27_historial_transacciones.sql.
 */
export const HISTORIAL_TRANSACCIONES_DDL: string[] = [
  `
  CREATE TABLE IF NOT EXISTS historial_transacciones (
    id_historial            SERIAL PRIMARY KEY,
    id_transaccion          INTEGER       NOT NULL,
    ciclo                   INTEGER       NOT NULL,
    id_usuario              INTEGER       NOT NULL REFERENCES usuarios (id_usuario),
    fecha                   DATE          NOT NULL,
    monto_transaccion       NUMERIC(12,2) NOT NULL DEFAULT 0,
    intereses_transaccion   NUMERIC(12,2) NOT NULL DEFAULT 0,
    descripcion             VARCHAR(250)  NULL,
    comentario              VARCHAR(75)   NULL,
    id_tipo_transaccion     INTEGER       NOT NULL,
    id_tipo_cuota           INTEGER       NOT NULL,
    id_categoria            INTEGER       NOT NULL REFERENCES categorias (id_categoria),
    id_subcategoria         INTEGER       NULL,
    id_metodo_transaccion   INTEGER       NOT NULL,
    id_estado_registro      INTEGER       NULL,
    pagocompartido          BOOLEAN       NOT NULL DEFAULT FALSE,
    cuotas_sin_intereses    BOOLEAN       NOT NULL DEFAULT FALSE,
    fecha_ultimo_pago       TIMESTAMP     NULL,
    id_detalle              INTEGER       NOT NULL,
    id_tipo_detalle         INTEGER       NOT NULL,
    id_participante         INTEGER       NOT NULL REFERENCES participantes (id_participante),
    id_usuario_relacionado  INTEGER       NULL,
    id_metodo_pago          INTEGER       NOT NULL,
    numero_cuota            INTEGER       NOT NULL,
    total_cuotas            INTEGER       NOT NULL,
    fecha_programada        DATE          NULL,
    fecha_pago              DATE          NULL,
    monto                   NUMERIC(12,2) NOT NULL DEFAULT 0,
    monto_pagado            NUMERIC(12,2) NOT NULL DEFAULT 0,
    interes_acumulado       NUMERIC(12,2) NOT NULL DEFAULT 0,
    interes_pagado          NUMERIC(12,2) NOT NULL DEFAULT 0,
    id_estado               INTEGER       NOT NULL,
    id_referencia_banco     VARCHAR(20)   NULL,
    nota                    VARCHAR(75)   NULL,
    fecha_archivado         TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_historial_transacciones_detalle UNIQUE (id_detalle)
  )
  `,
  `
  CREATE INDEX IF NOT EXISTS idx_historial_transacciones_transaccion
  ON historial_transacciones (id_transaccion, ciclo)
  `,
  `
  CREATE INDEX IF NOT EXISTS idx_historial_transacciones_usuario
  ON historial_transacciones (id_usuario, fecha)
  `,
];

/** Copia cuotas al historial. $1 = id_transaccion, $2 = ids de detalle (int[]). */
export const ARCHIVAR_CUOTAS_SQL = `
  INSERT INTO historial_transacciones (
    id_transaccion, ciclo, id_usuario, fecha, monto_transaccion, intereses_transaccion,
    descripcion, comentario, id_tipo_transaccion, id_tipo_cuota, id_categoria,
    id_subcategoria, id_metodo_transaccion, id_estado_registro, pagocompartido,
    cuotas_sin_intereses, fecha_ultimo_pago, id_detalle, id_tipo_detalle, id_participante,
    id_usuario_relacionado, id_metodo_pago, numero_cuota, total_cuotas, fecha_programada,
    fecha_pago, monto, monto_pagado, interes_acumulado, interes_pagado, id_estado,
    id_referencia_banco, nota
  )
  SELECT
    t.id_transaccion,
    (SELECT COALESCE(MAX(h.ciclo), 0) + 1
       FROM historial_transacciones h
      WHERE h.id_transaccion = t.id_transaccion),
    t.id_usuario, t.fecha, t.monto, COALESCE(t.intereses, 0),
    t.descripcion, t.comentario, t.id_tipo_transaccion, COALESCE(t.id_tipo_cuota, 1), t.id_categoria,
    t.id_subcategoria, t.id_metodo_pago, t.id_estado_registro, COALESCE(t.pagocompartido, FALSE),
    COALESCE(t.cuotas_sin_intereses, FALSE), t.fecha_ultimo_pago, d.id, d.id_tipo_transaccion, d.id_participante,
    d.id_usuario_relacionado, d.id_metodo_pago, d.numero_cuota, d.total_cuotas, d.fecha_programada,
    d.fecha_pago, COALESCE(d.monto, 0), COALESCE(d.monto_pagado, 0), COALESCE(d.interes_acumulado, 0),
    COALESCE(d.interes_pagado, 0), d.id_estado, d.id_referencia_banco, d.nota
  FROM transacciones t
  JOIN detalle_transacciones d ON d.id_transaccion = t.id_transaccion
  WHERE t.id_transaccion = $1::int
    AND d.id = ANY($2::int[])
  RETURNING id_historial
`;

/**
 * Cuotas del historial visibles para un usuario: los ciclos de sus transacciones y
 * los que le compartieron. $1 = id_usuario, $2 = id_transaccion o NULL (todas).
 */
export const HISTORIAL_VISIBLE_SQL = `
  SELECT
    h.*,
    TO_CHAR(h.fecha, 'YYYY-MM-DD')            AS fecha_iso,
    TO_CHAR(h.fecha_programada, 'YYYY-MM-DD') AS fecha_programada_iso,
    TO_CHAR(h.fecha_pago, 'YYYY-MM-DD')       AS fecha_pago_iso
  FROM historial_transacciones h
  WHERE ($2::int IS NULL OR h.id_transaccion = $2::int)
    AND (
          h.id_usuario = $1::int
       OR EXISTS (
            SELECT 1
            FROM historial_transacciones propia
            WHERE propia.id_transaccion = h.id_transaccion
              AND propia.ciclo = h.ciclo
              AND propia.id_usuario_relacionado = $1::int
          )
    )
  ORDER BY h.id_transaccion, h.ciclo, h.id_historial
`;
