-- Cuotas marcadas como PAGADO que aun tienen saldo sin cubrir
-- (monto_pagado < monto) y cuyo metodo de pago calcula intereses.
SELECT
  t.id_transaccion,
  t.descripcion,
  u.username AS usuario_propietario,
  CASE
    WHEN dt.id_tipo_transaccion = 1 THEN 'Titular'
    ELSE COALESCE(part.nombre_participante, '-')
  END AS participante,
  dt.id AS id_detalle,
  dt.numero_cuota,
  dt.total_cuotas,
  ec.nombre_estado AS estado_cuota,
  et.nombre_estado AS estado_transaccion,
  mp.nombre_metodo AS metodo_pago,
  mp.tasa_anual,
  dt.monto,
  dt.monto_pagado,
  (COALESCE(dt.monto, 0) - COALESCE(dt.monto_pagado, 0))::numeric(12, 2) AS saldo_no_cubierto,
  dt.fecha_inicio_interes,
  dt.fecha_pago,
  dt.fecha_ultimo_calculo,
  dt.dias_interes,
  dt.interes_acumulado,
  dt.interes_pagado,
  dt.interes_pendiente,
  dt.id_referencia_banco,
  dt.fecha_creacion
FROM detalle_transacciones dt
INNER JOIN transacciones t
  ON t.id_transaccion = dt.id_transaccion
INNER JOIN estados_transaccion ec
  ON ec.id_estado = dt.id_estado
INNER JOIN estados_transaccion et
  ON et.id_estado = t.id_estado
INNER JOIN metodos_pago mp
  ON mp.id_metodo = dt.id_metodo_pago
LEFT JOIN participantes part
  ON part.id_participante = dt.id_participante
LEFT JOIN usuarios u
  ON u.id_usuario = t.id_usuario
WHERE UPPER(ec.nombre_estado) = 'PAGADO'
  AND COALESCE(mp.calcula_interes, false) = true
  AND COALESCE(mp.tasa_anual, 0) > 0
  AND COALESCE(dt.monto, 0) - COALESCE(dt.monto_pagado, 0) > 0
ORDER BY saldo_no_cubierto DESC, t.id_transaccion, dt.numero_cuota;
