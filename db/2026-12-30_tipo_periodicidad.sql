-- Periodicidad de los pagos: catalogo tipo_periodicidad y, en cada cuota, el tipo y el dia
-- (solo para dia fijo). Se repite en todas las cuotas de la persona.
-- Se puede ejecutar mas de una vez.
-- (El backend tambien lo aplica al iniciar en TransaccionesSchemaBootstrapService.)

DO $$
BEGIN
  CREATE TABLE IF NOT EXISTS tipo_periodicidad (
    id_tipo_periodicidad SERIAL PRIMARY KEY,
    descripcion          VARCHAR(50) NOT NULL,
    estado               BOOLEAN     NOT NULL DEFAULT TRUE,
    fecha_creacion       TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  INSERT INTO tipo_periodicidad (id_tipo_periodicidad, descripcion)
  VALUES (1, 'DIA FIJO DEL MES'), (2, 'QUINCENAL'), (3, 'FIN DE MES')
  ON CONFLICT (id_tipo_periodicidad) DO NOTHING;

  -- Las columnas y el llenado inicial solo se hacen la primera vez.
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'detalle_transacciones'
      AND column_name = 'id_tipo_periodicidad'
  ) THEN
    ALTER TABLE detalle_transacciones
      ADD COLUMN id_tipo_periodicidad INTEGER NULL
        REFERENCES tipo_periodicidad (id_tipo_periodicidad),
      ADD COLUMN dia_programado INTEGER NULL
        CHECK (dia_programado BETWEEN 1 AND 31);

    -- Deduce la periodicidad del ritmo de las ultimas fechas de cada persona.
    -- Con una sola fecha o fechas irregulares queda en NULL.
    WITH fechas AS (
      SELECT DISTINCT id_transaccion, id_participante, fecha_programada::date AS fecha
      FROM detalle_transacciones
      WHERE fecha_programada IS NOT NULL
        AND id_estado <> 2
    ),
    numeradas AS (
      SELECT
        *,
        (date_trunc('month', fecha) + INTERVAL '1 month - 1 day')::date AS fin_mes,
        ROW_NUMBER() OVER (
          PARTITION BY id_transaccion, id_participante ORDER BY fecha DESC
        ) AS posicion,
        LAG(fecha) OVER (
          PARTITION BY id_transaccion, id_participante ORDER BY fecha
        ) AS anterior
      FROM fechas
    ),
    resumen AS (
      SELECT
        id_transaccion,
        id_participante,
        COUNT(*) AS cantidad,
        MAX(fecha - anterior) FILTER (WHERE posicion = 1) AS dias,
        BOOL_AND(EXTRACT(DAY FROM fecha) = 15 OR fecha = fin_mes)
          FILTER (WHERE posicion <= 2) AS es_quincenal,
        BOOL_AND(fecha = fin_mes) AS es_fin_mes,
        MAX(EXTRACT(DAY FROM fecha))::int AS dia,
        MAX(fecha) FILTER (WHERE posicion = 1) AS ultima,
        MAX(anterior) FILTER (WHERE posicion = 1) AS penultima
      FROM numeradas
      WHERE posicion <= 3
      GROUP BY id_transaccion, id_participante
    ),
    deducida AS (
      SELECT
        id_transaccion,
        id_participante,
        dia,
        CASE
          WHEN dias <= 20 THEN CASE WHEN es_quincenal THEN 2 END
          WHEN es_fin_mes THEN 3
          WHEN date_trunc('month', ultima) = date_trunc('month', penultima) + INTERVAL '1 month'
            AND ultima = LEAST(
              date_trunc('month', ultima)::date + dia - 1,
              (date_trunc('month', ultima) + INTERVAL '1 month - 1 day')::date
            )
            AND penultima = LEAST(
              date_trunc('month', penultima)::date + dia - 1,
              (date_trunc('month', penultima) + INTERVAL '1 month - 1 day')::date
            )
            THEN 1
        END AS tipo
      FROM resumen
      WHERE cantidad > 1
    )
    UPDATE detalle_transacciones d
    SET
      id_tipo_periodicidad = x.tipo,
      dia_programado = CASE WHEN x.tipo = 1 THEN x.dia END
    FROM deducida x
    WHERE x.tipo IS NOT NULL
      AND d.id_transaccion = x.id_transaccion
      AND d.id_participante = x.id_participante
      AND d.id_estado <> 2;
  END IF;

  -- Pago unico: quien tiene una sola cuota (solo la primera vez).
  IF NOT EXISTS (SELECT 1 FROM tipo_periodicidad WHERE id_tipo_periodicidad = 4) THEN
    INSERT INTO tipo_periodicidad (id_tipo_periodicidad, descripcion)
    VALUES (4, 'PAGO UNICO');

    UPDATE detalle_transacciones d
    SET id_tipo_periodicidad = 4
    FROM (
      SELECT id_transaccion, id_participante
      FROM detalle_transacciones
      WHERE id_estado <> 2
      GROUP BY id_transaccion, id_participante
      HAVING COUNT(*) = 1
    ) unica
    WHERE d.id_transaccion = unica.id_transaccion
      AND d.id_participante = unica.id_participante
      AND d.id_estado <> 2
      AND d.id_tipo_periodicidad IS NULL;
  END IF;

  PERFORM setval(
    pg_get_serial_sequence('tipo_periodicidad', 'id_tipo_periodicidad'),
    (SELECT MAX(id_tipo_periodicidad) FROM tipo_periodicidad)
  );
END $$;
