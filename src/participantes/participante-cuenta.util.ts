import { DataSource } from 'typeorm';

import { Participante } from './entities/participante.entity';

type ParticipanteCuenta = Pick<Participante, 'es_titular' | 'id_usuario_cuenta'>;

export function getIdUsuarioTitular(participante: ParticipanteCuenta): number | null {
  return participante.es_titular ? participante.id_usuario_cuenta ?? null : null;
}

export function getIdUsuarioRelacionado(participante: ParticipanteCuenta): number | null {
  return participante.es_titular ? null : participante.id_usuario_cuenta ?? null;
}

// Unifica id_usuario_titular e id_usuario_relacionado en id_usuario_cuenta + es_titular.
// Se ejecuta una sola vez (marcador: tabla participantes_respaldo_cuenta) y deja un respaldo
// de los valores originales. Las columnas antiguas no se eliminan.
export async function ensureParticipantesCuentaSchema(dataSource: DataSource): Promise<void> {
  await dataSource.query(`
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

        -- La ficha titular pasa a ser del propio usuario, salvo que su dueno actual
        -- la haya usado en transacciones propias (se deja intacta para no alterar historial).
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
  `);

  await dataSource.query(`
    CREATE INDEX IF NOT EXISTS idx_participantes_id_usuario_cuenta
    ON participantes (id_usuario_cuenta)
  `);
}
