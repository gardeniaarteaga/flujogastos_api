-- Consolidado anual por participante (cierre anual).
-- Una fila por anio + usuario + participante + tipo de transaccion + forma de pago.
-- El backend tambien la crea al arrancar (CierreAnualService) si no existe.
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
);

CREATE INDEX IF NOT EXISTS idx_consolidado_anual_usuario_anio
  ON consolidado_anual_participantes (id_usuario, anio);
