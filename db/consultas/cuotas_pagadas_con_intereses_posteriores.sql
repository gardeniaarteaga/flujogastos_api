-- Cuotas que ya estaban pagadas y aun asi siguieron generando intereses.
-- Una cuota pagada debe quedar con interes_pendiente = 0, su
-- fecha_ultimo_calculo no debe moverse despues de la fecha_pago y sus
-- dias_interes no deben pasar de los dias transcurridos hasta el pago.
WITH cuotas_pagadas AS (
  SELECT
    t.id_transaccion,
    t.descripcion,
    u.username AS usuario_propietario,
    CASE
      WHEN dt.id_tipo_transaccion = 1 THEN 'Titular'
      ELSE COALESCE(part.nombre_participante, '-')
    END AS participante,
    dt.id AS id_detalle,
    dt.id_participante,
    dt.numero_cuota,
    dt.total_cuotas,
    ec.nombre_estado AS estado_cuota,
    et.nombre_estado AS estado_transaccion,
    mp.nombre_metodo AS metodo_pago,
    mp.tasa_anual,
    dt.monto,
    dt.monto_pagado,
    GREATEST(COALESCE(dt.monto, 0) - COALESCE(dt.monto_pagado, 0), 0) AS saldo_no_cubierto,
    dt.fecha_inicio_interes,
    dt.fecha_pago,
    dt.fecha_ultimo_calculo,
    COALESCE(dt.dias_interes, 0) AS dias_interes,
    CASE
      WHEN dt.fecha_inicio_interes IS NULL THEN 0
      ELSE GREATEST((dt.fecha_pago - dt.fecha_inicio_interes) + 1, 0)
    END AS dias_hasta_el_pago,
    COALESCE(dt.interes_acumulado, 0) AS interes_acumulado,
    COALESCE(dt.interes_pagado, 0) AS interes_pagado,
    COALESCE(dt.interes_pendiente, 0) AS interes_pendiente
  FROM detalle_transacciones dt
  INNER JOIN transacciones t
    ON t.id_transaccion = dt.id_transaccion
  INNER JOIN estados_transaccion ec
    ON ec.id_estado = dt.id_estado
  INNER JOIN estados_transaccion et
    ON et.id_estado = t.id_estado
  LEFT JOIN metodos_pago mp
    ON mp.id_metodo = dt.id_metodo_pago
  LEFT JOIN participantes part
    ON part.id_participante = dt.id_participante
  LEFT JOIN usuarios u
    ON u.id_usuario = t.id_usuario
  WHERE UPPER(ec.nombre_estado) = 'PAGADO'
    AND dt.fecha_pago IS NOT NULL
    AND COALESCE(mp.calcula_interes, false) = true
    AND COALESCE(mp.tasa_anual, 0) > 0
)
SELECT
  cp.id_transaccion,
  cp.descripcion,
  cp.usuario_propietario,
  cp.participante,
  cp.id_detalle,
  cp.numero_cuota,
  cp.total_cuotas,
  cp.estado_cuota,
  cp.estado_transaccion,
  cp.metodo_pago,
  cp.tasa_anual,
  cp.monto,
  cp.monto_pagado,
  cp.saldo_no_cubierto,
  cp.fecha_inicio_interes,
  cp.fecha_pago,
  cp.fecha_ultimo_calculo,
  cp.dias_hasta_el_pago,
  cp.dias_interes,
  GREATEST(cp.dias_interes - cp.dias_hasta_el_pago, 0) AS dias_interes_despues_del_pago,
  cp.interes_acumulado,
  cp.interes_pagado,
  cp.interes_pendiente AS interes_registrado_despues_del_pago,
  ROUND(
    (cp.tasa_anual / 100.0 / 365.0)
      * cp.saldo_no_cubierto
      * GREATEST(cp.dias_interes - cp.dias_hasta_el_pago, 0),
    2
  ) AS interes_estimado_despues_del_pago,
  CONCAT_WS(
    ', ',
    CASE WHEN cp.interes_pendiente > 0 THEN 'interes pendiente despues de pagada' END,
    CASE WHEN cp.fecha_ultimo_calculo > cp.fecha_pago THEN 'calculo posterior al pago' END,
    CASE WHEN cp.dias_interes > cp.dias_hasta_el_pago THEN 'dias de interes mas alla del pago' END
  ) AS motivo
FROM cuotas_pagadas cp
WHERE cp.interes_pendiente > 0
   OR cp.fecha_ultimo_calculo > cp.fecha_pago
   OR cp.dias_interes > cp.dias_hasta_el_pago
ORDER BY
  interes_estimado_despues_del_pago DESC,
  cp.id_transaccion,
  cp.id_participante,
  cp.numero_cuota;
