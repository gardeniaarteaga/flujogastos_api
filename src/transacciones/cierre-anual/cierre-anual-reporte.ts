import type { ConsolidadoAnualItem } from './cierre-anual.service';

/** Cuota borrada por el cierre (incluye las anuladas de transacciones cerradas). */
export interface ReporteCuotaEliminada {
  id_transaccion: number;
  fecha: string;
  id_usuario: number;
  nombre_usuario: string | null;
  descripcion: string | null;
  comentario: string | null;
  monto_transaccion: number;
  id_tipo_transaccion: number;
  nombre_tipo_transaccion: string | null;
  nombre_categoria: string | null;
  id_detalle: number;
  id_participante: number;
  nombre_participante: string | null;
  es_titular: boolean;
  nombre_metodo_pago: string | null;
  numero_cuota: number;
  total_cuotas: number;
  fecha_pago: string | null;
  monto: number;
  monto_pagado: number;
  intereses_pagados: number;
  total_pagado: number;
  anulada: boolean;
  nombre_estado: string | null;
}

export interface ReporteCierreAnualInput {
  anio: number;
  fechaEjecucion: Date;
  ejecutadoPor: string;
  usuarios: number;
  transacciones: number;
  cuotas: number;
  notificaciones: number;
  resumen: ConsolidadoAnualItem[];
  cuotasEliminadas: ReporteCuotaEliminada[];
}

/** tipo_transaccion: 1 = Debito (gasto), 2 = Credito (ingreso). */
const TIPO_TRANSACCION_CREDITO_ID = 2;

type TipoMovimiento = 'debito' | 'credito';

/** Orden en que se listan los tipos. Nunca se suman entre si. */
const TIPOS_MOVIMIENTO: { tipo: TipoMovimiento; etiqueta: string }[] = [
  { tipo: 'debito', etiqueta: 'DEBITO' },
  { tipo: 'credito', etiqueta: 'CREDITO' },
];

const tipoMovimiento = (item: { id_tipo_transaccion: number }): TipoMovimiento =>
  item.id_tipo_transaccion === TIPO_TRANSACCION_CREDITO_ID ? 'credito' : 'debito';

const ANCHO = 132;
const EOL = '\r\n';

type Columna = { titulo: string; ancho: number; derecha?: boolean };

const COLUMNAS_CONSOLIDADO: Columna[] = [
  { titulo: 'Usuario', ancho: 20 },
  { titulo: 'Participante', ancho: 22 },
  { titulo: 'Titular', ancho: 7 },
  { titulo: 'Tipo', ancho: 12 },
  { titulo: 'Trans.', ancho: 6, derecha: true },
  { titulo: 'Cuotas', ancho: 6, derecha: true },
  { titulo: 'Gastado', ancho: 13, derecha: true },
  { titulo: 'Capital pag.', ancho: 13, derecha: true },
  { titulo: 'Interes pag.', ancho: 12, derecha: true },
  { titulo: 'Total pagado', ancho: 13, derecha: true },
];

const COLUMNAS_CUOTA: Columna[] = [
  { titulo: 'Cuota', ancho: 7 },
  { titulo: 'Participante', ancho: 22 },
  { titulo: 'Titular', ancho: 7 },
  { titulo: 'Forma de pago', ancho: 20 },
  { titulo: 'Fecha pago', ancho: 10 },
  { titulo: 'Monto', ancho: 12, derecha: true },
  { titulo: 'Capital pag.', ancho: 12, derecha: true },
  { titulo: 'Interes pag.', ancho: 12, derecha: true },
  { titulo: 'Total pagado', ancho: 12, derecha: true },
  { titulo: 'Estado', ancho: 10 },
];

const formatoMonto = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const money = (value: number): string => formatoMonto.format(value);

const pad = (value: string, ancho: number, derecha = false): string => {
  const texto = value.length > ancho ? `${value.slice(0, ancho - 1)}~` : value;
  return derecha ? texto.padStart(ancho) : texto.padEnd(ancho);
};

const fila = (columnas: Columna[], valores: string[]): string =>
  columnas.map((col, index) => pad(valores[index] ?? '', col.ancho, col.derecha)).join(' ');

const encabezado = (columnas: Columna[]): string[] => [
  fila(
    columnas,
    columnas.map((col) => col.titulo),
  ),
  columnas.map((col) => '-'.repeat(col.ancho)).join(' '),
];

const titulo = (texto: string): string[] => ['', '='.repeat(ANCHO), texto, '='.repeat(ANCHO)];

const subtitulo = (texto: string): string[] => ['', texto, '-'.repeat(texto.length)];

const fechaHora = (fecha: Date): string => {
  const dos = (n: number) => String(n).padStart(2, '0');
  return (
    `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())} ` +
    `${dos(fecha.getHours())}:${dos(fecha.getMinutes())}:${dos(fecha.getSeconds())}`
  );
};

const sello = (fecha: Date): string => fechaHora(fecha).replace(/[-: ]/g, '');

type Totales = {
  transacciones: number;
  cuotas: number;
  gastado: number;
  pagado: number;
  intereses: number;
  total: number;
};

const sumar = (items: ConsolidadoAnualItem[]): Totales =>
  items.reduce<Totales>(
    (acc, item) => ({
      transacciones: acc.transacciones + item.cantidad_transacciones,
      cuotas: acc.cuotas + item.cantidad_cuotas,
      gastado: acc.gastado + item.monto_gastado,
      pagado: acc.pagado + item.monto_pagado,
      intereses: acc.intereses + item.intereses_pagados,
      total: acc.total + item.total_pagado,
    }),
    { transacciones: 0, cuotas: 0, gastado: 0, pagado: 0, intereses: 0, total: 0 },
  );

/** Ancho de las 4 primeras columnas (usuario..tipo) para la etiqueta de totales. */
const ANCHO_ETIQUETA =
  COLUMNAS_CONSOLIDADO.slice(0, 4).reduce((acc, col) => acc + col.ancho, 0) + 3;

/**
 * Fila de subtotal/total. `transacciones` es el conteo de transacciones distintas:
 * una transaccion repartida entre varios participantes aparece en varias filas.
 */
const filaTotales = (etiqueta: string, totales: Totales, transacciones: number): string =>
  `${pad(etiqueta, ANCHO_ETIQUETA)} ` +
  fila(COLUMNAS_CONSOLIDADO.slice(4), [
    String(transacciones),
    String(totales.cuotas),
    money(totales.gastado),
    money(totales.pagado),
    money(totales.intereses),
    money(totales.total),
  ]);

/** Construye el reporte en texto plano de todo lo que borro el cierre anual. */
export function buildReporteCierreAnual(input: ReporteCierreAnualInput): {
  nombre_archivo: string;
  contenido: string;
} {
  const lineas: string[] = [];
  const cuotasAnuladas = input.cuotasEliminadas.filter((cuota) => cuota.anulada).length;

  // Transacciones distintas por tipo y por tipo + forma de pago (solo cuotas activas,
  // igual que el consolidado).
  const transaccionesPorClave = new Map<string, Set<number>>();
  const claveMetodo = (tipo: TipoMovimiento, metodo: string | null) => `${tipo}|${metodo ?? ''}`;

  for (const cuota of input.cuotasEliminadas) {
    if (cuota.anulada) {
      continue;
    }

    const tipo = tipoMovimiento(cuota);

    for (const clave of [tipo, claveMetodo(tipo, cuota.nombre_metodo_pago)]) {
      const ids = transaccionesPorClave.get(clave) ?? new Set<number>();
      ids.add(cuota.id_transaccion);
      transaccionesPorClave.set(clave, ids);
    }
  }

  const grupos = TIPOS_MOVIMIENTO.map(({ tipo, etiqueta }) => {
    const items = input.resumen.filter((item) => tipoMovimiento(item) === tipo);
    return {
      tipo,
      etiqueta,
      items,
      totales: sumar(items),
      transacciones: transaccionesPorClave.get(tipo)?.size ?? 0,
    };
  }).filter((grupo) => grupo.items.length > 0);

  lineas.push(...titulo(`REPORTE DE CIERRE ANUAL ${input.anio}`));
  lineas.push(
    `Fecha de ejecucion        : ${fechaHora(input.fechaEjecucion)}`,
    `Ejecutado por             : ${input.ejecutadoPor}`,
    `Usuarios afectados        : ${input.usuarios}`,
    `Transacciones eliminadas  : ${input.transacciones}`,
    `Cuotas eliminadas         : ${input.cuotas}` +
      (cuotasAnuladas > 0 ? ` (incluye ${cuotasAnuladas} anuladas, no suman al consolidado)` : ''),
    `Notificaciones eliminadas : ${input.notificaciones}`,
  );

  for (const { tipo, etiqueta, totales, transacciones } of grupos) {
    lineas.push(
      ...subtitulo(`${etiqueta} (${tipo === 'credito' ? 'ingresos' : 'gastos'})`),
      `Transacciones             : ${transacciones}`,
      `${tipo === 'credito' ? 'Monto ingresado' : 'Monto gastado  '}           : ${money(totales.gastado)}`,
      `Capital pagado            : ${money(totales.pagado)}`,
      `Intereses pagados         : ${money(totales.intereses)}`,
      `Total pagado              : ${money(totales.total)}`,
    );
  }

  lineas.push(
    '',
    'La informacion detallada de estas transacciones se elimino de la base de datos y no se',
    'puede recuperar. Sus montos quedaron guardados en la tabla consolidado_anual_participantes.',
  );

  // 1) Consolidado guardado por forma de pago: cada una sale una sola vez, con un
  // subtotal por tipo (Debito y Credito no se suman entre si).
  lineas.push(...titulo('1. CONSOLIDADO GUARDADO POR FORMA DE PAGO'));

  const metodos = [...new Set(input.resumen.map((item) => item.nombre_metodo_pago ?? ''))].sort(
    (a, b) => a.localeCompare(b),
  );

  for (const clave of metodos) {
    const metodo = clave || 'Sin forma de pago';
    const gruposMetodo = grupos
      .map((grupo) => ({
        ...grupo,
        items: grupo.items.filter((item) => (item.nombre_metodo_pago ?? '') === clave),
      }))
      .filter((grupo) => grupo.items.length > 0);

    lineas.push(...subtitulo(`Forma de pago: ${metodo}`));
    lineas.push(...encabezado(COLUMNAS_CONSOLIDADO));

    for (const item of gruposMetodo.flatMap((grupo) => grupo.items)) {
      lineas.push(
        fila(COLUMNAS_CONSOLIDADO, [
          item.nombre_usuario ?? `Usuario ${item.id_usuario}`,
          item.nombre_participante ?? `Participante ${item.id_participante}`,
          item.es_titular ? 'Si' : 'No',
          item.nombre_tipo_transaccion ?? '-',
          String(item.cantidad_transacciones),
          String(item.cantidad_cuotas),
          money(item.monto_gastado),
          money(item.monto_pagado),
          money(item.intereses_pagados),
          money(item.total_pagado),
        ]),
      );
    }

    for (const grupo of gruposMetodo) {
      lineas.push(
        filaTotales(
          `Subtotal ${grupo.etiqueta} ${metodo}`,
          sumar(grupo.items),
          transaccionesPorClave.get(claveMetodo(grupo.tipo, clave))?.size ?? 0,
        ),
      );
    }
  }

  lineas.push('');

  for (const grupo of grupos) {
    lineas.push(filaTotales(`TOTAL ${grupo.etiqueta}`, grupo.totales, grupo.transacciones));
  }

  // 2) Detalle de cada transaccion y cuota eliminada.
  lineas.push(...titulo('2. DETALLE DE TRANSACCIONES ELIMINADAS'));

  const porTransaccion = new Map<number, ReporteCuotaEliminada[]>();

  for (const cuota of input.cuotasEliminadas) {
    porTransaccion.set(cuota.id_transaccion, [
      ...(porTransaccion.get(cuota.id_transaccion) ?? []),
      cuota,
    ]);
  }

  for (const [idTransaccion, cuotas] of porTransaccion) {
    const t = cuotas[0];
    lineas.push(
      '',
      `Transaccion #${idTransaccion} | Fecha ${t.fecha} | Usuario: ${t.nombre_usuario ?? `Usuario ${t.id_usuario}`}` +
        ` | Tipo: ${t.nombre_tipo_transaccion ?? '-'} | Categoria: ${t.nombre_categoria ?? '-'}` +
        ` | Monto: ${money(t.monto_transaccion)}`,
    );

    if (t.descripcion) {
      lineas.push(`  Descripcion: ${t.descripcion}`);
    }

    if (t.comentario) {
      lineas.push(`  Comentario : ${t.comentario}`);
    }

    lineas.push(...encabezado(COLUMNAS_CUOTA).map((linea) => `  ${linea}`));

    for (const cuota of cuotas) {
      lineas.push(
        `  ${fila(COLUMNAS_CUOTA, [
          `${cuota.numero_cuota}/${cuota.total_cuotas}`,
          cuota.nombre_participante ?? `Participante ${cuota.id_participante}`,
          cuota.es_titular ? 'Si' : 'No',
          cuota.nombre_metodo_pago ?? '-',
          cuota.fecha_pago ?? '-',
          money(cuota.monto),
          money(cuota.monto_pagado),
          money(cuota.intereses_pagados),
          money(cuota.total_pagado),
          cuota.anulada ? 'ANULADA' : (cuota.nombre_estado ?? '-'),
        ])}`,
      );
    }
  }

  lineas.push('', '='.repeat(ANCHO), 'Fin del reporte', '='.repeat(ANCHO), '');

  return {
    nombre_archivo: `cierre-anual-${input.anio}-${sello(input.fechaEjecucion)}.txt`,
    contenido: lineas.join(EOL),
  };
}
