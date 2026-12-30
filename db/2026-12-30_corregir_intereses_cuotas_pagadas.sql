-- Corrige el interes de las cuotas PAGADAS: quita el pendiente que no se debe y
-- conserva el interes que realmente se pago (interes_pagado no se modifica).
-- Se puede ejecutar mas de una vez sin efectos adicionales.
BEGIN;

-- 1. Cuotas pagadas: muestra cada cuota corregida.
UPDATE detalle_transacciones dt
SET
  interes_acumulado = COALESCE(dt.interes_pagado, 0),
  interes_pendiente = 0
FROM estados_transaccion ec
WHERE ec.id_estado = dt.id_estado
  AND ec.flag = 'T'
  AND UPPER(ec.nombre_estado) = 'PAGADO'
  AND COALESCE(dt.interes_pendiente, 0) <> 0
RETURNING dt.id, dt.id_transaccion, dt.numero_cuota,
          dt.interes_pagado, dt.interes_acumulado, dt.interes_pendiente;

-- 2. Transacciones: el total solo suma cuotas pendientes o con pago parcial.
UPDATE transacciones t
SET intereses = r.total
FROM (
  SELECT
    dt.id_transaccion,
    COALESCE(SUM(dt.interes_pendiente) FILTER (
      WHERE UPPER(ec.nombre_estado) IN ('PENDIENTE', 'PAGO PARCIAL')
    ), 0)::numeric(12, 2) AS total
  FROM detalle_transacciones dt
  LEFT JOIN estados_transaccion ec ON ec.id_estado = dt.id_estado
  GROUP BY dt.id_transaccion
) r
WHERE r.id_transaccion = t.id_transaccion
  AND t.intereses IS DISTINCT FROM r.total
RETURNING t.id_transaccion, t.intereses;

COMMIT;
