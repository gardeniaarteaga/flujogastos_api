-- Ciclos anteriores de transacciones renovadas con el mismo id (una fila por cuota pagada).
-- El API tambien la crea al arrancar.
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
);

CREATE INDEX IF NOT EXISTS idx_historial_transacciones_transaccion
ON historial_transacciones (id_transaccion, ciclo);

CREATE INDEX IF NOT EXISTS idx_historial_transacciones_usuario
ON historial_transacciones (id_usuario, fecha);
