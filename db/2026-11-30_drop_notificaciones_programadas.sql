-- Elimina la funcionalidad "Notificaciones programadas".
-- Solo queda "Recordatorios de pago activos" (transacciones con recordatorio de pago).
-- La tabla notificaciones (campanita: pago asignado, cobro ingresado, pago recibido) NO se toca.
--
-- IMPORTANTE: desplegar primero la API sin el codigo de notificaciones programadas;
-- la version anterior recreaba estas tablas al iniciar.
-- Esta operacion NO se puede deshacer. Respaldar antes si se quieren conservar los datos.

-- 0) Verificacion previa (solo lectura)
SELECT COUNT(*) AS notificaciones_programadas FROM notificaciones_programadas;
SELECT COUNT(*) AS periodicidades FROM periodicidad;

-- 1) Eliminacion (notificaciones_programadas referencia a periodicidad, va primero)
BEGIN;

DROP TABLE IF EXISTS notificaciones_programadas;
DROP SEQUENCE IF EXISTS notificaciones_programadas_id_seq;
DROP TABLE IF EXISTS periodicidad;

COMMIT;
