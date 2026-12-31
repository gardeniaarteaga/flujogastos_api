-- Agrega el tipo 3 = CUOTAS FIJAS (gastos definidos por el monto de su cuota: el total
-- es la cuota mensual por la cantidad de cuotas). Si existe la columna cuotas_fijas,
-- pasa sus transacciones al tipo 3 y la elimina. Se puede ejecutar mas de una vez.
-- (El backend tambien lo aplica al iniciar en TransaccionesSchemaBootstrapService.)

DO $$
BEGIN
  IF to_regclass('tipo_cuotas') IS NOT NULL THEN
    INSERT INTO tipo_cuotas (id_tipo_cuota, descripcion)
    VALUES (3, 'CUOTAS FIJAS')
    ON CONFLICT (id_tipo_cuota) DO NOTHING;

    PERFORM setval(
      pg_get_serial_sequence('tipo_cuotas', 'id_tipo_cuota'),
      (SELECT MAX(id_tipo_cuota) FROM tipo_cuotas)
    );
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'transacciones'
      AND column_name = 'cuotas_fijas'
  ) THEN
    UPDATE transacciones
    SET id_tipo_cuota = 3
    WHERE cuotas_fijas
      AND COALESCE(id_tipo_cuota, 1) = 1;

    ALTER TABLE transacciones DROP COLUMN cuotas_fijas;
  END IF;
END $$;
