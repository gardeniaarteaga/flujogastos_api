-- Nota opcional por participante en detalle_transacciones.
-- Se repite en todas las cuotas del participante; el titular siempre queda en NULL.
-- (El backend tambien la crea al iniciar en TransaccionesSchemaBootstrapService.)

ALTER TABLE detalle_transacciones
ADD COLUMN IF NOT EXISTS nota VARCHAR(75) NULL;
