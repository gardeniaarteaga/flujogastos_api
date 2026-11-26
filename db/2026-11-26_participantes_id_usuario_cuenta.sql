-- Unifica participantes.id_usuario_titular e id_usuario_relacionado en:
--   id_usuario_cuenta : cuenta de usuario que representa el participante
--   es_titular        : TRUE si es la ficha propia del usuario (antes id_usuario_titular)
-- La API ejecuta este mismo bloque al iniciar (ensureParticipantesCuentaSchema).
-- Es idempotente: solo migra si no existe la tabla participantes_respaldo_cuenta.
-- Las columnas antiguas NO se eliminan.

-- 0) Verificacion previa (solo lectura): fichas titulares a nombre de otro usuario.
--    Las que tengan detalles_creados_por_el_dueno > 0 se dejan con su dueno actual.
SELECT
  p.id_participante,
  p.id_usuario AS dueno,
  p.id_usuario_titular AS titular,
  (
    SELECT COUNT(*)
    FROM detalle_transacciones dt
    JOIN transacciones t ON t.id_transaccion = dt.id_transaccion
    WHERE dt.id_participante = p.id_participante
      AND t.id_usuario = p.id_usuario
  ) AS detalles_creados_por_el_dueno
FROM participantes p
WHERE p.id_usuario_titular IS NOT NULL
  AND p.id_usuario <> p.id_usuario_titular;

-- 1) Migracion
DO $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('participantes_id_usuario_cuenta'));

  ALTER TABLE participantes
  ADD COLUMN IF NOT EXISTS id_usuario_titular INTEGER;

  ALTER TABLE participantes
  ADD COLUMN IF NOT EXISTS id_usuario_relacionado INTEGER;

  ALTER TABLE participantes
  ADD COLUMN IF NOT EXISTS id_usuario_cuenta INTEGER;

  ALTER TABLE participantes
  ADD COLUMN IF NOT EXISTS es_titular BOOLEAN NOT NULL DEFAULT FALSE;

  IF to_regclass('public.participantes_respaldo_cuenta') IS NULL THEN
    CREATE TABLE participantes_respaldo_cuenta AS
    SELECT
      id_participante,
      id_usuario,
      id_usuario_titular,
      id_usuario_relacionado,
      NOW() AS fecha_respaldo
    FROM participantes;

    UPDATE participantes
    SET
      id_usuario_cuenta = COALESCE(id_usuario_titular, id_usuario_relacionado),
      es_titular = id_usuario_titular IS NOT NULL;

    UPDATE participantes AS participante
    SET id_usuario = participante.id_usuario_titular
    WHERE participante.id_usuario_titular IS NOT NULL
      AND participante.id_usuario <> participante.id_usuario_titular
      AND NOT EXISTS (
        SELECT 1
        FROM detalle_transacciones AS detalle
        INNER JOIN transacciones AS transaccion
          ON transaccion.id_transaccion = detalle.id_transaccion
        WHERE detalle.id_participante = participante.id_participante
          AND transaccion.id_usuario = participante.id_usuario
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_participantes_id_usuario_cuenta
ON participantes (id_usuario_cuenta);

-- 2) Verificacion posterior (debe devolver 0 filas): diferencias contra el respaldo.
SELECT p.id_participante
FROM participantes p
JOIN participantes_respaldo_cuenta r ON r.id_participante = p.id_participante
WHERE p.id_usuario_cuenta IS DISTINCT FROM COALESCE(r.id_usuario_titular, r.id_usuario_relacionado)
   OR p.es_titular <> (r.id_usuario_titular IS NOT NULL);

-- 3) Reversion (solo si se vuelve a la version anterior de la API).
--    Restaura duenos desde el respaldo y recalcula las columnas antiguas desde las nuevas
--    (incluye participantes creados despues de la migracion).
-- UPDATE participantes p
-- SET id_usuario = r.id_usuario
-- FROM participantes_respaldo_cuenta r
-- WHERE r.id_participante = p.id_participante
--   AND p.id_usuario <> r.id_usuario;
--
-- UPDATE participantes
-- SET
--   id_usuario_titular = CASE WHEN es_titular THEN id_usuario_cuenta END,
--   id_usuario_relacionado = CASE WHEN es_titular THEN NULL ELSE id_usuario_cuenta END;
