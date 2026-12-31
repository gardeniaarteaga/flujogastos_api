import { TransaccionesService } from "./transacciones.service";
import { DetalleTransaccion } from "./entities/detalle-transaccion.entity";
import { Transaccion } from "./entities/transaccion.entity";
import { EntityManager } from "typeorm";

type RepositoryMock<T = unknown> = {
  find: jest.Mock<Promise<T[]>, [unknown?]>;
  findOne: jest.Mock<Promise<T | null>, [unknown?]>;
  manager: { getRepository: jest.Mock };
};

const createRepositoryMock = <T = unknown>(): RepositoryMock<T> => ({
  find: jest.fn().mockResolvedValue([]),
  findOne: jest.fn().mockResolvedValue(null),
  manager: {
    getRepository: jest.fn(() => ({ find: jest.fn().mockResolvedValue([]) })),
  },
});

describe("TransaccionesService", () => {
  it("crea las cuotas compartidas pendientes y solo marca pagada la cuota unica 1/1 del titular", async () => {
    const service = new TransaccionesService(
      {} as never,
      createRepositoryMock<Transaccion>() as never,
      createRepositoryMock<DetalleTransaccion>() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      {} as never,
    );
    const serviceInternals = service as any;
    const manager = {
      create: jest.fn((_entity, value) => value),
      find: jest.fn().mockResolvedValue([
        { id_participante: 30, id_usuario_cuenta: 99, es_titular: false },
      ]),
      save: jest.fn().mockImplementation(async (_entity, value) => value),
    } as unknown as EntityManager;
    const resolvedInput = {
      fecha: "2026-05-23",
      calcula_interes: false,
      cuotas_sin_intereses: false,
      titular_cuota_unica_pagada: true,
      fecha_inicio_interes: null,
      monto: 100,
      intereses: 0,
      id_tipo_transaccion: 1,
      id_metodo_pago: 10,
      id_categoria: 5,
      id_subcategoria: null,
      id_estado: 4,
      descripcion: "Compartido",
      pagocompartido: true,
      cantidad_cuotas_titular: 1,
      cuotas_titular: [{ monto: 40, fecha_programada: "2026-05-23" }],
      participantes_detalle: [
        {
          id_participante: 30,
          monto: 60,
          cantidad_cuotas: 1,
          cuotas: [{ monto: 60, fecha_programada: "2026-05-24" }],
        },
      ],
    };

    const detalles = await serviceInternals.saveDetallesTransaccion(
      manager,
      1,
      1,
      20,
      resolvedInput,
      3,
      5,
    );

    expect(detalles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id_participante: 20,
          numero_cuota: 1,
          total_cuotas: 1,
          id_estado: 5,
          monto_pagado: "40.00",
          fecha_pago: "2026-05-23",
        }),
        expect.objectContaining({
          id_participante: 30,
          numero_cuota: 1,
          total_cuotas: 1,
          id_estado: 3,
          monto_pagado: "0.00",
          fecha_pago: null,
        }),
      ]),
    );
  });

  it("al crear un ingreso pagado marca todas las cuotas con fecha actual y monto pagado completo", async () => {
    const service = new TransaccionesService(
      {} as never,
      createRepositoryMock<Transaccion>() as never,
      createRepositoryMock<DetalleTransaccion>() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      {} as never,
    );
    const serviceInternals = service as any;
    jest
      .spyOn(serviceInternals, "todayAsLocalIsoDate")
      .mockReturnValue("2026-05-31");
    const manager = {
      create: jest.fn((_entity, value) => value),
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn().mockImplementation(async (_entity, value) => value),
    } as unknown as EntityManager;
    const resolvedInput = {
      fecha: "2026-05-20",
      calcula_interes: false,
      cuotas_sin_intereses: false,
      titular_cuota_unica_pagada: false,
      fecha_inicio_interes: null,
      monto: 100,
      intereses: 0,
      id_tipo_transaccion: 2,
      id_metodo_pago: 10,
      id_categoria: 5,
      id_subcategoria: null,
      id_estado: 5,
      descripcion: "Ingreso pagado",
      pagocompartido: false,
      cantidad_cuotas_titular: 2,
      cuotas_titular: [
        { monto: 50, fecha_programada: "2026-06-10" },
        { monto: 50, fecha_programada: "2026-06-25" },
      ],
      participantes_detalle: [],
    };

    const detalles = await serviceInternals.saveDetallesTransaccion(
      manager,
      1,
      1,
      20,
      resolvedInput,
      3,
      5,
    );

    expect(detalles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          numero_cuota: 1,
          total_cuotas: 2,
          id_estado: 5,
          fecha_programada: "2026-05-31",
          fecha_pago: "2026-05-31",
          monto_pagado: "50.00",
        }),
        expect.objectContaining({
          numero_cuota: 2,
          total_cuotas: 2,
          id_estado: 5,
          fecha_programada: "2026-05-31",
          fecha_pago: "2026-05-31",
          monto_pagado: "50.00",
        }),
      ]),
    );
  });

  it("al actualizar un ingreso pagado completa fecha_pago actual en cuotas pendientes o nuevas", async () => {
    const service = new TransaccionesService(
      {} as never,
      createRepositoryMock<Transaccion>() as never,
      createRepositoryMock<DetalleTransaccion>() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      {} as never,
    );
    const serviceInternals = service as any;
    jest
      .spyOn(serviceInternals, "todayAsLocalIsoDate")
      .mockReturnValue("2026-05-31");
    const manager = {
      create: jest.fn((_entity, value) => value),
      save: jest.fn().mockImplementation(async (_entity, value) => value),
    } as unknown as EntityManager;
    const existingDetalles = [
      {
        id: 100,
        id_usuario: 1,
        id_transaccion: 1,
        fecha_pago: null,
        fecha_programada: "2026-06-10",
        fecha_inicio_interes: null,
        interes_acumulado: "0.00",
        interes_pagado: "0.00",
        interes_pendiente: "0.00",
        fecha_ultimo_calculo: null,
        dias_interes: 0,
        id_participante: 20,
        id_usuario_relacionado: null,
        monto: "40.00",
        monto_pagado: "0.00",
        numero_cuota: 1,
        total_cuotas: 1,
        id_tipo_transaccion: 2,
        id_metodo_pago: 10,
        id_estado: 3,
        fecha_creacion: new Date("2026-05-01T10:00:00.000Z"),
      } as DetalleTransaccion,
    ];
    const resolvedInput = {
      fecha: "2026-05-20",
      calcula_interes: false,
      cuotas_sin_intereses: false,
      titular_cuota_unica_pagada: false,
      fecha_inicio_interes: null,
      monto: 100,
      intereses: 0,
      id_tipo_transaccion: 2,
      id_metodo_pago: 10,
      id_categoria: 5,
      id_subcategoria: null,
      id_estado: 5,
      descripcion: "Ingreso pagado editado",
      pagocompartido: false,
      cantidad_cuotas_titular: 2,
      cuotas_titular: [
        { monto: 40, fecha_programada: "2026-06-10" },
        { monto: 60, fecha_programada: "2026-06-25" },
      ],
      participantes_detalle: [],
    };

    const detalles = await serviceInternals.updateDetallesPreservingAppliedPayments(
      manager,
      existingDetalles,
      20,
      resolvedInput,
      3,
      5,
    );

    expect(detalles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          numero_cuota: 1,
          total_cuotas: 2,
          id_estado: 5,
          fecha_programada: "2026-05-31",
          fecha_pago: "2026-05-31",
          monto_pagado: "40.00",
        }),
        expect.objectContaining({
          numero_cuota: 2,
          total_cuotas: 2,
          id_estado: 5,
          fecha_programada: "2026-05-31",
          fecha_pago: "2026-05-31",
          monto_pagado: "60.00",
        }),
      ]),
    );
  });

  it("aplica el cambio masivo de estado sobre todas las cuotas", async () => {
    const service = new TransaccionesService(
      {} as never,
      createRepositoryMock<Transaccion>() as never,
      createRepositoryMock<DetalleTransaccion>() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      {} as never,
    );
    const serviceInternals = service as any;
    jest
      .spyOn(serviceInternals, "todayAsLocalIsoDate")
      .mockReturnValue("2026-06-03");
    const manager = {
      save: jest.fn().mockImplementation(async (_entity, value) => value),
    } as unknown as EntityManager;
    const baseDetalle = {
      id: 100,
      id_usuario: 1,
      id_transaccion: 1,
      fecha_pago: "2026-05-31",
      fecha_programada: "2026-06-10",
      fecha_inicio_interes: null,
      interes_acumulado: "4.00",
      interes_pagado: "1.00",
      interes_pendiente: "3.00",
      fecha_ultimo_calculo: "2026-05-31",
      dias_interes: 5,
      id_participante: 20,
      id_usuario_relacionado: null,
      monto: "40.00",
      monto_pagado: "15.00",
      numero_cuota: 1,
      total_cuotas: 1,
      id_tipo_transaccion: 1,
      id_metodo_pago: 10,
      id_estado: 4,
      fecha_creacion: new Date("2026-05-01T10:00:00.000Z"),
    } as DetalleTransaccion;

    const pagados = await serviceInternals.applyManagedEstadoChangeToDetalles(
      manager,
      [{ ...baseDetalle }],
      5,
      3,
      5,
    );
    expect(pagados[0]).toEqual(
      expect.objectContaining({
        id_estado: 5,
        fecha_pago: "2026-06-03",
        monto_pagado: "40.00",
        interes_pagado: "4.00",
        interes_pendiente: "0.00",
      }),
    );

    const pendientes = await serviceInternals.applyManagedEstadoChangeToDetalles(
      manager,
      [{ ...baseDetalle }],
      3,
      3,
      5,
    );
    expect(pendientes[0]).toEqual(
      expect.objectContaining({
        id_estado: 3,
        fecha_pago: null,
        monto_pagado: "0.00",
        interes_pagado: "0.00",
        interes_pendiente: "0.00",
      }),
    );

    const anulados = await serviceInternals.applyManagedEstadoChangeToDetalles(
      manager,
      [{ ...baseDetalle }],
      2,
      3,
      5,
    );
    expect(anulados[0]).toEqual(
      expect.objectContaining({
        id_estado: 2,
        fecha_pago: null,
        monto_pagado: "0.00",
        interes_pagado: "0.00",
        interes_pendiente: "0.00",
      }),
    );
  });

  it("muestra el estado guardado de la transaccion aunque las cuotas vencidas sigan pendientes", async () => {
    const transaccionesRepository = createRepositoryMock<Transaccion>();
    const detalleRepository = createRepositoryMock<DetalleTransaccion>();
    const formasPagoRepository = createRepositoryMock();
    const categoriasRepository = createRepositoryMock();
    const subcategoriasRepository = createRepositoryMock();
    const participantesRepository = createRepositoryMock();
    const estadosRepository = createRepositoryMock();
    const tiposTransaccionRepository = createRepositoryMock();
    const usuariosRepository = createRepositoryMock();

    formasPagoRepository.find.mockResolvedValue([
      { id_metodo: 10, nombre_metodo: "Tarjeta", calcula_interes: false },
    ]);
    categoriasRepository.find.mockResolvedValue([
      { id_categoria: 5, nombre_categoria: "Servicios" },
    ]);
    tiposTransaccionRepository.find.mockResolvedValue([
      { id_tipo: 2, nombre: "Ingreso" },
    ]);
    participantesRepository.find.mockResolvedValue([
      {
        id_participante: 20,
        nombre_participante: "Titular",
      },
    ]);
    estadosRepository.find.mockResolvedValue([
      {
        id_estado: 3,
        nombre_estado: "PENDIENTE",
        estado: "ACTIVO",
        flag: "T",
      },
      {
        id_estado: 4,
        nombre_estado: "PAGO PARCIAL",
        estado: "ACTIVO",
        flag: "T",
      },
      {
        id_estado: 5,
        nombre_estado: "PAGADO",
        estado: "ACTIVO",
        flag: "T",
      },
      {
        id_estado: 6,
        nombre_estado: "PENDIENTE",
        estado: "ACTIVO",
        flag: "R",
      },
      {
        id_estado: 8,
        nombre_estado: "COMPLETADO",
        estado: "ACTIVO",
        flag: "R",
      },
    ]);

    const service = new TransaccionesService(
      {} as never,
      transaccionesRepository as never,
      detalleRepository as never,
      formasPagoRepository as never,
      categoriasRepository as never,
      subcategoriasRepository as never,
      participantesRepository as never,
      estadosRepository as never,
      tiposTransaccionRepository as never,
      usuariosRepository as never,
      {} as never,
    );

    const transaccion = {
      id_transaccion: 1,
      id_usuario: 1,
      fecha: "2026-05-01",
      monto: "100.00",
      id_tipo_transaccion: 2,
      id_metodo_pago: 10,
      id_categoria: 5,
      id_subcategoria: null,
      id_estado: 3,
      id_estado_registro: 6,
      descripcion: "Ingreso editado",
      intereses: "0.00",
      saldo_pendiente: "100.00",
      cuotas_sin_intereses: false,
      fecha_ultimo_pago: null,
      fecha_creacion: new Date("2026-05-01T10:00:00.000Z"),
      pagocompartido: false,
    } as Transaccion;

    const detalles = [
      {
        id: 100,
        id_usuario: 1,
        id_transaccion: 1,
        fecha_pago: null,
        fecha_programada: "2026-05-02",
        fecha_inicio_interes: null,
        interes_acumulado: "0.00",
        interes_pagado: "0.00",
        interes_pendiente: "0.00",
        fecha_ultimo_calculo: null,
        dias_interes: 0,
        id_participante: 20,
        id_usuario_relacionado: null,
        monto: "50.00",
        monto_pagado: "0.00",
        numero_cuota: 1,
        total_cuotas: 2,
        id_tipo_transaccion: 2,
        id_metodo_pago: 10,
        id_estado: 3,
        fecha_creacion: new Date("2026-05-01T10:00:00.000Z"),
      } as DetalleTransaccion,
      {
        id: 101,
        id_usuario: 1,
        id_transaccion: 1,
        fecha_pago: null,
        fecha_programada: "2026-05-03",
        fecha_inicio_interes: null,
        interes_acumulado: "0.00",
        interes_pagado: "0.00",
        interes_pendiente: "0.00",
        fecha_ultimo_calculo: null,
        dias_interes: 0,
        id_participante: 20,
        id_usuario_relacionado: null,
        monto: "50.00",
        monto_pagado: "0.00",
        numero_cuota: 2,
        total_cuotas: 2,
        id_tipo_transaccion: 2,
        id_metodo_pago: 10,
        id_estado: 3,
        fecha_creacion: new Date("2026-05-01T10:00:00.000Z"),
      } as DetalleTransaccion,
    ];

    const [response] = await (
      service as unknown as {
        buildDetailedResponses: (
          transacciones: Transaccion[],
          idUsuario: number,
          detallesPrecargados?: DetalleTransaccion[],
        ) => Promise<Array<Record<string, unknown>>>;
      }
    ).buildDetailedResponses([transaccion], 1, detalles);

    expect(response.id_estado).toBe(3);
    expect(response.nombre_estado).toBe("PENDIENTE");
    expect(response.participantes_detalle).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 100, id_estado: 3 }),
        expect.objectContaining({ id: 101, id_estado: 3 }),
      ]),
    );
  });

  it("respeta el id_estado enviado al editar y no lo reemplaza por la forma de pago", async () => {
    const service = new TransaccionesService(
      {} as never,
      createRepositoryMock<Transaccion>() as never,
      createRepositoryMock<DetalleTransaccion>() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      {} as never,
    );
    const serviceInternals = service as any;
    const transaccionExistente = {
      id_transaccion: 5,
      id_usuario: 3,
      fecha: "2026-05-15",
      monto: "500.00",
      id_tipo_transaccion: 1,
      id_metodo_pago: 3,
      id_categoria: 10,
      id_subcategoria: 49,
      id_estado: 4,
      id_estado_registro: 5,
      descripcion: "GRACIELA",
      intereses: "0.00",
      saldo_pendiente: "500.00",
      cuotas_sin_intereses: false,
      fecha_ultimo_pago: null,
      fecha_creacion: new Date("2026-05-15T21:49:37.553Z"),
      pagocompartido: false,
    } as Transaccion;

    jest
      .spyOn(serviceInternals, "findVisibleTipoTransaccion")
      .mockResolvedValue({ id_tipo: 1 });
    jest.spyOn(serviceInternals, "findVisibleFormaPago").mockResolvedValue({
      id_metodo: 3,
      calcula_interes: false,
      tipo_producto: { pago_inmediato: false },
    });
    jest
      .spyOn(serviceInternals, "findVisibleCategoria")
      .mockResolvedValue({ id_categoria: 10 });
    jest
      .spyOn(serviceInternals, "validateRequiredSubcategoria")
      .mockResolvedValue(undefined);
    jest.spyOn(serviceInternals, "findVisibleSubcategoria").mockResolvedValue({
      id_subcategoria: 49,
    });
    jest.spyOn(serviceInternals, "findEstado").mockResolvedValue({
      id_estado: 1,
    });
    const resolveEstadoDesdeFormaPagoSpy = jest
      .spyOn(serviceInternals, "resolveEstadoTransaccionDesdeFormaPago")
      .mockResolvedValue(4);

    const resolvedInput = await serviceInternals.resolveTransaccionInput(
      { id_estado: 1 },
      3,
      transaccionExistente,
    );

    expect(resolvedInput.id_estado).toBe(1);
    expect(resolveEstadoDesdeFormaPagoSpy).not.toHaveBeenCalled();
  });

  it("mantiene el encabezado y el registro como anulados aunque existan cuotas con saldo pendiente", async () => {
    const transaccionesRepository = createRepositoryMock<Transaccion>();
    const detalleRepository = createRepositoryMock<DetalleTransaccion>();
    const formasPagoRepository = createRepositoryMock();
    const categoriasRepository = createRepositoryMock();
    const subcategoriasRepository = createRepositoryMock();
    const participantesRepository = createRepositoryMock();
    const estadosRepository = createRepositoryMock();
    const tiposTransaccionRepository = createRepositoryMock();
    const usuariosRepository = createRepositoryMock();

    formasPagoRepository.find.mockResolvedValue([
      { id_metodo: 10, nombre_metodo: "Tarjeta", calcula_interes: false },
    ]);
    categoriasRepository.find.mockResolvedValue([
      { id_categoria: 5, nombre_categoria: "Servicios" },
    ]);
    tiposTransaccionRepository.find.mockResolvedValue([
      { id_tipo: 1, nombre: "Gasto" },
    ]);
    participantesRepository.find.mockResolvedValue([
      {
        id_participante: 20,
        nombre_participante: "Titular",
      },
    ]);
    estadosRepository.find.mockResolvedValue([
      {
        id_estado: 2,
        nombre_estado: "ANULADO",
        estado: "ACTIVO",
        flag: "T",
      },
      {
        id_estado: 3,
        nombre_estado: "PENDIENTE",
        estado: "ACTIVO",
        flag: "T",
      },
      {
        id_estado: 4,
        nombre_estado: "PAGO PARCIAL",
        estado: "ACTIVO",
        flag: "T",
      },
      {
        id_estado: 5,
        nombre_estado: "PAGADO",
        estado: "ACTIVO",
        flag: "T",
      },
      {
        id_estado: 7,
        nombre_estado: "ANULADO",
        estado: "ACTIVO",
        flag: "R",
      },
    ]);

    const service = new TransaccionesService(
      {} as never,
      transaccionesRepository as never,
      detalleRepository as never,
      formasPagoRepository as never,
      categoriasRepository as never,
      subcategoriasRepository as never,
      participantesRepository as never,
      estadosRepository as never,
      tiposTransaccionRepository as never,
      usuariosRepository as never,
      {} as never,
    );

    const transaccion = {
      id_transaccion: 1,
      id_usuario: 1,
      fecha: "2026-05-15",
      monto: "100.00",
      id_tipo_transaccion: 1,
      id_metodo_pago: 10,
      id_categoria: 5,
      id_subcategoria: null,
      id_estado: 2,
      id_estado_registro: 7,
      descripcion: "Pago anulado",
      intereses: "0.00",
      saldo_pendiente: "100.00",
      cuotas_sin_intereses: false,
      fecha_ultimo_pago: null,
      fecha_creacion: new Date("2026-05-15T10:00:00.000Z"),
      pagocompartido: false,
    } as Transaccion;

    const detalles = [
      {
        id: 100,
        id_usuario: 1,
        id_transaccion: 1,
        fecha_pago: null,
        fecha_programada: "2026-05-20",
        fecha_inicio_interes: null,
        interes_acumulado: "0.00",
        interes_pagado: "0.00",
        interes_pendiente: "0.00",
        fecha_ultimo_calculo: null,
        dias_interes: 0,
        id_participante: 20,
        id_usuario_relacionado: null,
        monto: "100.00",
        monto_pagado: "0.00",
        numero_cuota: 1,
        total_cuotas: 1,
        id_tipo_transaccion: 1,
        id_metodo_pago: 10,
        id_estado: 2,
        fecha_creacion: new Date("2026-05-15T10:00:00.000Z"),
      } as DetalleTransaccion,
    ];

    const [response] = await (
      service as unknown as {
        buildDetailedResponses: (
          transacciones: Transaccion[],
          idUsuario: number,
          detallesPrecargados?: DetalleTransaccion[],
        ) => Promise<Array<Record<string, unknown>>>;
      }
    ).buildDetailedResponses([transaccion], 1, detalles);

    expect(response.id_estado).toBe(2);
    expect(response.nombre_estado).toBe("ANULADO");
    expect(response.id_estado_registro).toBe(7);
    expect(response.nombre_estado_registro).toBe("ANULADO");
    expect(response.saldo_pendiente).toBe(0);
    expect(response.participantes_detalle).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 100,
          id_estado: 2,
          nombre_estado: "ANULADO",
          saldo_pendiente: 0,
        }),
      ]),
    );
  });

  it("conserva el estado editado en la transaccion al actualizar varias cuotas sin pagos aplicados", async () => {
    const manager = {
      save: jest.fn(async (_entity: unknown, value: unknown) => value),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    const dataSource = {
      transaction: jest.fn(async (callback: (managerArg: typeof manager) => Promise<void>) =>
        callback(manager),
      ),
    };
    const transaccionesRepository = createRepositoryMock<Transaccion>();
    const detalleRepository = createRepositoryMock<DetalleTransaccion>();
    const formasPagoRepository = createRepositoryMock();
    const categoriasRepository = createRepositoryMock();
    const subcategoriasRepository = createRepositoryMock();
    const participantesRepository = createRepositoryMock();
    const estadosRepository = createRepositoryMock();
    const tiposTransaccionRepository = createRepositoryMock();
    const usuariosRepository = createRepositoryMock();
    const notificacionesService = {
      syncPagoAsignadoNotificationsSafely: jest.fn().mockResolvedValue(undefined),
    };

    const service = new TransaccionesService(
      dataSource as never,
      transaccionesRepository as never,
      detalleRepository as never,
      formasPagoRepository as never,
      categoriasRepository as never,
      subcategoriasRepository as never,
      participantesRepository as never,
      estadosRepository as never,
      tiposTransaccionRepository as never,
      usuariosRepository as never,
      notificacionesService as never,
    );
    const serviceInternals = service as unknown as {
      findOwnedTransaccion: jest.Mock;
      resolveTransaccionInput: jest.Mock;
      findEstadoByFlagAndName: jest.Mock;
      saveDetallesTransaccion: jest.Mock;
      findOneDetailed: jest.Mock;
    };

    const transaccion = {
      id_transaccion: 1,
      id_usuario: 1,
      fecha: "2026-05-01",
      monto: "100.00",
      id_tipo_transaccion: 2,
      id_metodo_pago: 10,
      id_categoria: 5,
      id_subcategoria: null,
      id_estado: 4,
      id_estado_registro: 6,
      descripcion: "Ingreso editado",
      intereses: "0.00",
      saldo_pendiente: "100.00",
      cuotas_sin_intereses: false,
      fecha_ultimo_pago: null,
      fecha_creacion: new Date("2026-05-01T10:00:00.000Z"),
      pagocompartido: false,
    } as Transaccion;
    const detallesExistentes = [
      {
        id: 100,
        id_usuario: 1,
        id_transaccion: 1,
        fecha_pago: null,
        fecha_programada: "2026-05-02",
        fecha_inicio_interes: null,
        interes_acumulado: "0.00",
        interes_pagado: "0.00",
        interes_pendiente: "0.00",
        fecha_ultimo_calculo: null,
        dias_interes: 0,
        id_participante: 20,
        id_usuario_relacionado: null,
        monto: "50.00",
        monto_pagado: "0.00",
        numero_cuota: 1,
        total_cuotas: 2,
        id_tipo_transaccion: 2,
        id_metodo_pago: 10,
        id_estado: 4,
        fecha_creacion: new Date("2026-05-01T10:00:00.000Z"),
      } as DetalleTransaccion,
      {
        id: 101,
        id_usuario: 1,
        id_transaccion: 1,
        fecha_pago: null,
        fecha_programada: "2026-05-03",
        fecha_inicio_interes: null,
        interes_acumulado: "0.00",
        interes_pagado: "0.00",
        interes_pendiente: "0.00",
        fecha_ultimo_calculo: null,
        dias_interes: 0,
        id_participante: 20,
        id_usuario_relacionado: null,
        monto: "50.00",
        monto_pagado: "0.00",
        numero_cuota: 2,
        total_cuotas: 2,
        id_tipo_transaccion: 2,
        id_metodo_pago: 10,
        id_estado: 4,
        fecha_creacion: new Date("2026-05-01T10:00:00.000Z"),
      } as DetalleTransaccion,
    ];
    const detallesEditados = detallesExistentes.map((detalle) => ({
      ...detalle,
      id_estado: 3,
    })) as DetalleTransaccion[];
    const resolvedInput = {
      fecha: "2026-05-01",
      calcula_interes: false,
      cuotas_sin_intereses: false,
      fecha_inicio_interes: null,
      monto: 100,
      intereses: 0,
      id_tipo_transaccion: 2,
      id_metodo_pago: 10,
      id_categoria: 5,
      id_subcategoria: null,
      id_estado: 3,
      descripcion: "Ingreso editado",
      pagocompartido: false,
      cantidad_cuotas_titular: 2,
      cuotas_titular: [
        { monto: 50, fecha_programada: "2026-05-02" },
        { monto: 50, fecha_programada: "2026-05-03" },
      ],
      participantes_detalle: [],
    };

    jest.spyOn(service as any, "findOwnedTransaccion").mockResolvedValue({
      transaccion,
      detalles: detallesExistentes,
      titularParticipante: { id_participante: 20 },
    });
    jest
      .spyOn(service as any, "resolveTransaccionInput")
      .mockResolvedValue(resolvedInput);
    jest
      .spyOn(service as any, "findEstadoByFlagAndName")
      .mockImplementation(async (...args: unknown[]) => {
        const [flag, nombre] = args as [string, string];
        const estados = new Map([
          ["T:PENDIENTE", { id_estado: 3 }],
          ["T:PAGO PARCIAL", { id_estado: 4 }],
          ["T:PAGADO", { id_estado: 5 }],
          ["R:PENDIENTE", { id_estado: 6 }],
          ["R:COMPLETADO", { id_estado: 8 }],
        ]);
        return estados.get(`${flag}:${nombre}`) as { id_estado: number };
      });
    jest
      .spyOn(service as any, "saveDetallesTransaccion")
      .mockResolvedValue(detallesEditados);
    jest
      .spyOn(service as any, "findOneDetailed")
      .mockResolvedValue({
        id_transaccion: 1,
        id_estado: 3,
        participantes_detalle: detallesEditados,
      });

    await service.update(1, { id_estado: 3 } as never, 1);

    const transaccionGuardadaFinal = manager.save.mock.calls
      .filter(([entity]) => entity === Transaccion)
      .at(-1)?.[1] as Transaccion;

    expect(transaccionGuardadaFinal.id_estado).toBe(3);
    expect(manager.delete).toHaveBeenCalledWith(DetalleTransaccion, {
      id_transaccion: 1,
      id_usuario: 1,
    });
    expect(serviceInternals.saveDetallesTransaccion).toHaveBeenCalled();
    expect(detallesEditados.map((detalle) => detalle.id_estado)).toEqual([3, 3]);
  });

  it("aplica pagos masivos agrupando cuotas por transaccion con el saldo pendiente actual", async () => {
    const detalleRepository = createRepositoryMock<DetalleTransaccion>();
    const service = new TransaccionesService(
      {} as never,
      createRepositoryMock<Transaccion>() as never,
      detalleRepository as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      {} as never,
    );
    const serviceInternals = service as any;

    detalleRepository.find.mockResolvedValue([
      {
        id: 11,
        id_transaccion: 1,
      },
      {
        id: 12,
        id_transaccion: 1,
      },
      {
        id: 21,
        id_transaccion: 2,
      },
    ] as DetalleTransaccion[]);

    jest
      .spyOn(serviceInternals, "findAccessibleTransaccion")
      .mockImplementation(async (...args: unknown[]) => {
        const [idTransaccion] = args as [number];

        return {
          transaccion: { id_transaccion: idTransaccion },
          detalles:
            idTransaccion === 1
              ? [
                  {
                    id: 11,
                    monto: "40.00",
                    monto_pagado: "10.00",
                    interes_pendiente: "0.00",
                    id_estado: 3,
                    id_usuario_relacionado: 9,
                    id_tipo_transaccion: 2,
                  },
                  {
                    id: 12,
                    monto: "30.00",
                    monto_pagado: "0.00",
                    interes_pendiente: "5.00",
                    id_estado: 4,
                    id_usuario_relacionado: 9,
                    id_tipo_transaccion: 2,
                  },
                ]
              : [
                  {
                    id: 21,
                    monto: "25.00",
                    monto_pagado: "0.00",
                    interes_pendiente: "0.00",
                    id_estado: 3,
                    id_usuario_relacionado: 9,
                    id_tipo_transaccion: 2,
                  },
                ],
          detallesCompletos: [],
          isOwner: false,
        };
      });
    const applyPagosSpy = jest
      .spyOn(service, "applyPagos")
      .mockResolvedValue({} as never);

    const response = await service.applyPagosMasivos(
      { ids_detalle: [11, 12, 21] },
      9,
    );

    expect(applyPagosSpy).toHaveBeenNthCalledWith(
      1,
      1,
      {
        pagos: [
          { id_detalle: 11, monto: 30 },
          { id_detalle: 12, monto: 35 },
        ],
      },
      9,
    );
    expect(applyPagosSpy).toHaveBeenNthCalledWith(
      2,
      2,
      {
        pagos: [{ id_detalle: 21, monto: 25 }],
      },
      9,
    );
    expect(response).toEqual({
      transacciones_actualizadas: [1, 2],
      detalles_pagados: 3,
    });
  });

  it("rechaza pagos masivos sobre cuotas que no pertenecen al usuario logueado", async () => {
    const detalleRepository = createRepositoryMock<DetalleTransaccion>();
    const service = new TransaccionesService(
      {} as never,
      createRepositoryMock<Transaccion>() as never,
      detalleRepository as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      {} as never,
    );
    const serviceInternals = service as any;

    detalleRepository.find.mockResolvedValue([
      {
        id: 11,
        id_transaccion: 1,
      },
    ] as DetalleTransaccion[]);

    jest.spyOn(serviceInternals, "findAccessibleTransaccion").mockResolvedValue({
      transaccion: { id_transaccion: 1 },
      detalles: [],
      detallesCompletos: [],
      isOwner: false,
    });
    const applyPagosSpy = jest
      .spyOn(service, "applyPagos")
      .mockResolvedValue({} as never);

    await expect(
      service.applyPagosMasivos({ ids_detalle: [11] }, 9),
    ).rejects.toThrow(
      "No tienes permiso para aplicar pagos sobre la cuota 11",
    );
    expect(applyPagosSpy).not.toHaveBeenCalled();
  });

  it.each([
    ["Visa", true],
    ["Efectivo", false],
  ])("crea notificacion de pago recibido cuando un participante paga una transaccion compartida ajena (%s)", async (nombreMetodo, ultimaCuotaPagada) => {
    const manager = {
      save: jest.fn(async (_entity: unknown, value: unknown) => value),
    };
    const dataSource = {
      transaction: jest.fn(
        async (callback: (managerArg: typeof manager) => Promise<void>) =>
          callback(manager),
      ),
    };
    const notificacionesService = {
      syncPagoAsignadoNotificationsSafely: jest.fn().mockResolvedValue(undefined),
      createCobroIngresadoNotificationsSafely: jest.fn().mockResolvedValue(undefined),
      createPagoRecibidoNotificationsSafely: jest.fn().mockResolvedValue(undefined),
    };

    const service = new TransaccionesService(
      dataSource as never,
      createRepositoryMock<Transaccion>() as never,
      createRepositoryMock<DetalleTransaccion>() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      notificacionesService as never,
    );
    const serviceInternals = service as any;
    serviceInternals.formasPagoRepository.findOne.mockResolvedValue({
      nombre_metodo: nombreMetodo,
    });

    jest.spyOn(serviceInternals, "findAccessibleTransaccion").mockResolvedValue({
      transaccion: {
        id_transaccion: 77,
        id_usuario: 1,
        fecha: "2026-06-10",
        descripcion: "Pago compartido de prueba",
        pagocompartido: true,
        id_tipo_transaccion: 1,
        saldo_pendiente: "25.00",
      },
      detalles: [
        {
          id: 501,
          id_participante: 30,
          id_usuario_relacionado: 9,
          monto: "25.00",
          monto_pagado: "0.00",
          interes_pagado: "0.00",
          interes_pendiente: "0.00",
          id_estado: 3,
          id_tipo_transaccion: 1,
          fecha_pago: null,
        },
      ],
      detallesCompletos: [
        {
          id: 501,
          id_participante: 30,
          id_usuario_relacionado: 9,
          monto: "25.00",
          monto_pagado: "0.00",
          interes_pagado: "0.00",
          interes_pendiente: "0.00",
          id_estado: 3,
          id_tipo_transaccion: 1,
          fecha_pago: null,
        },
      ],
      isOwner: false,
    });
    jest
      .spyOn(serviceInternals, "findEstadoByFlagAndName")
      .mockImplementation(async (...args: unknown[]) => {
        const [flag, nombre] = args as [string, string];
        const estados = new Map([
          ["T:PENDIENTE", { id_estado: 3 }],
          ["T:PAGO PARCIAL", { id_estado: 4 }],
          ["T:PAGADO", { id_estado: 5 }],
        ]);
        return estados.get(`${flag}:${nombre}`) as { id_estado: number };
      });
    jest
      .spyOn(serviceInternals, "findOneDetailed")
      .mockResolvedValue({ id_transaccion: 77 });
    jest
      .spyOn(serviceInternals, "todayAsLocalIsoDate")
      .mockReturnValue("2026-06-10");

    await service.applyPagos(
      77,
      {
        pagos: [{ id_detalle: 501, monto: 25 }],
      } as never,
      9,
    );

    expect(
      notificacionesService.createPagoRecibidoNotificationsSafely,
    ).toHaveBeenCalledWith({
      idUsuarioOrigen: 9,
      idUsuarioDestino: 1,
      idTransaccion: 77,
      descripcion: "Pago compartido de prueba",
      fecha: "2026-06-10",
      ultimaCuotaPagada,
      deudaCancelada: false,
      detalles: [
        {
          id_participante: 30,
          monto: 25,
        },
      ],
    });
  });

  it("al pagar una cuota deja de sumar su interes y el de las ya pagadas", async () => {
    const save = jest.fn(async (_entity: unknown, value: unknown) => value);
    const repo = () => createRepositoryMock() as never;
    const service = new TransaccionesService(
      {
        transaction: (callback: (value: unknown) => unknown) =>
          callback({ save }),
      } as never,
      repo(),
      repo(),
      repo(),
      repo(),
      repo(),
      repo(),
      repo(),
      repo(),
      repo(),
      {
        createCobroIngresadoNotificationsSafely: jest.fn(),
        createPagoRecibidoNotificationsSafely: jest.fn(),
      } as never,
    );
    const internals = service as any;
    const estados: Record<string, number> = {
      PAGADO: 1,
      "PAGO PARCIAL": 3,
      PENDIENTE: 4,
    };
    const cuota = (id: number, idEstado: number, interes: string) => ({
      id,
      id_participante: 30,
      fecha_programada: `2026-0${id}-10`,
      numero_cuota: id,
      monto: "25.00",
      monto_pagado: idEstado === 1 ? "25.00" : "0.00",
      interes_pagado: "0.00",
      interes_pendiente: interes,
      id_estado: idEstado,
      id_tipo_transaccion: 1,
    });
    const detalles = [cuota(1, 1, "9.00"), cuota(2, 4, "2.00"), cuota(3, 4, "1.50")];
    const transaccion = {
      id_transaccion: 77,
      id_usuario: 9,
      id_tipo_transaccion: 1,
      intereses: "12.50",
      saldo_pendiente: "53.50",
    };

    internals.formasPagoRepository.findOne.mockResolvedValue({
      nombre_metodo: "Tarjeta",
    });
    jest
      .spyOn(internals, "findEstadoByFlagAndName")
      .mockImplementation(async (...args: unknown[]) => ({
        id_estado: estados[args[1] as string],
      }));
    jest.spyOn(internals, "findOneDetailed").mockResolvedValue({});
    jest.spyOn(internals, "findAccessibleTransaccion").mockResolvedValue({
      transaccion,
      detalles,
      detallesCompletos: detalles,
      isOwner: true,
    });

    await service.applyPagos(
      77,
      { pagos: [{ id_detalle: 2, monto: 27 }] } as never,
      9,
    );

    expect(detalles[1]).toMatchObject({
      id_estado: 1,
      interes_pagado: "2.00",
      interes_pendiente: "0.00",
    });
    expect(transaccion.intereses).toBe("1.50");
    expect(transaccion.saldo_pendiente).toBe("26.50");
  });

  describe("deudaCancelada al aplicar pagos de un participante", () => {
    const cuota = (
      id: number,
      idParticipante: number,
      fecha: string,
      pagada: boolean,
    ) => ({
      id,
      id_participante: idParticipante,
      fecha_programada: fecha,
      monto: "25.00",
      monto_pagado: pagada ? "25.00" : "0.00",
      interes_pagado: "0.00",
      interes_pendiente: "0.00",
      id_estado: pagada ? 5 : 3,
      id_tipo_transaccion: 1,
    });

    it.each([
      [
        "avisa al pagar su ultima cuota aunque otros deban",
        [
          cuota(1, 30, "2026-05-10", true),
          cuota(2, 30, "2026-06-10", false),
          cuota(3, 40, "2026-06-10", false),
        ],
        true,
      ],
      [
        "no avisa si le quedan cuotas",
        [
          cuota(2, 30, "2026-06-10", false),
          cuota(3, 30, "2026-07-10", false),
        ],
        false,
      ],
      [
        "no avisa en un solo pago",
        [cuota(2, 30, "2026-06-10", false)],
        false,
      ],
      [
        "no avisa en un solo pago dividido por un pago parcial",
        [
          cuota(1, 30, "2026-06-10", true),
          cuota(2, 30, "2026-06-10", false),
        ],
        false,
      ],
    ])("%s", async (_nombre, detalles, esperado) => {
      const manager = {
        save: jest.fn(async (_entity: unknown, value: unknown) => value),
      };
      const notificaciones = {
        createCobroIngresadoNotificationsSafely: jest.fn(),
        createPagoRecibidoNotificationsSafely: jest.fn(),
      };
      const repo = () => createRepositoryMock() as never;
      const service = new TransaccionesService(
        {
          transaction: (callback: (value: typeof manager) => unknown) =>
            callback(manager),
        } as never,
        repo(),
        repo(),
        repo(),
        repo(),
        repo(),
        repo(),
        repo(),
        repo(),
        repo(),
        notificaciones as never,
      );
      const internals = service as any;
      const estados: Record<string, number> = {
        PENDIENTE: 3,
        "PAGO PARCIAL": 4,
        PAGADO: 5,
      };

      jest
        .spyOn(internals, "findEstadoByFlagAndName")
        .mockImplementation(async (...args: unknown[]) => ({
          id_estado: estados[args[1] as string],
        }));
      jest.spyOn(internals, "findOneDetailed").mockResolvedValue({});
      jest.spyOn(internals, "findAccessibleTransaccion").mockResolvedValue({
        transaccion: {
          id_transaccion: 77,
          id_usuario: 1,
          pagocompartido: true,
          id_tipo_transaccion: 1,
        },
        detalles: detalles.filter((item) => item.id_participante === 30),
        detallesCompletos: detalles,
        isOwner: false,
      });

      await service.applyPagos(
        77,
        { pagos: [{ id_detalle: 2, monto: 25 }] } as never,
        9,
      );

      expect(
        notificaciones.createPagoRecibidoNotificationsSafely,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          idUsuarioDestino: 1,
          deudaCancelada: esperado,
        }),
      );
    });
  });

  it("normaliza el participante visible en transacciones recibidas para que el filtro incluya pagos a nombre del usuario", async () => {
    const detalleRepository = createRepositoryMock<DetalleTransaccion>();
    const formasPagoRepository = createRepositoryMock();
    const categoriasRepository = createRepositoryMock();
    const subcategoriasRepository = createRepositoryMock();
    const participantesRepository = createRepositoryMock();
    const estadosRepository = createRepositoryMock();
    const tiposRepository = createRepositoryMock();
    const usuariosRepository = createRepositoryMock();

    const service = new TransaccionesService(
      {} as never,
      createRepositoryMock<Transaccion>() as never,
      detalleRepository as never,
      formasPagoRepository as never,
      categoriasRepository as never,
      subcategoriasRepository as never,
      participantesRepository as never,
      estadosRepository as never,
      tiposRepository as never,
      usuariosRepository as never,
      {} as never,
    );
    const serviceInternals = service as any;

    formasPagoRepository.find.mockResolvedValue([
      {
        id_metodo: 10,
        nombre_metodo: "Tarjeta",
        calcula_interes: false,
        tasa_anual: null,
      },
    ]);
    tiposRepository.find.mockResolvedValue([{ id_tipo: 1, nombre: "Gasto" }]);
    categoriasRepository.find.mockResolvedValue([
      { id_categoria: 5, nombre_categoria: "Servicios" },
    ]);
    subcategoriasRepository.find.mockResolvedValue([]);
    estadosRepository.find.mockResolvedValue([
      { id_estado: 3, flag: "T", estado: "ACTIVO", nombre_estado: "PENDIENTE" },
      { id_estado: 8, flag: "R", estado: "ACTIVO", nombre_estado: "PENDIENTE" },
      {
        id_estado: 9,
        flag: "R",
        estado: "ACTIVO",
        nombre_estado: "COMPLETADO",
      },
    ]);
    usuariosRepository.find.mockResolvedValue([
      {
        id_usuario: 1,
        username: "raul.zepeda",
        nombre_completo: "Raul Zepeda",
      },
    ]);
    participantesRepository.find.mockResolvedValue([
      {
        id_participante: 30,
        nombre_participante: "Nombre externo del usuario",
      },
      {
        id_participante: 40,
        nombre_participante: "Titular externo",
      },
    ]);
    participantesRepository.findOne.mockResolvedValue({
      id_participante: 20,
      id_usuario_cuenta: 9,
      es_titular: true,
      nombre_participante: "Mi participante titular",
    });

    const response = await serviceInternals.buildDetailedResponses(
      [
        {
          id_transaccion: 77,
          id_usuario: 1,
          fecha: "2026-06-10",
          monto: "25.00",
          intereses: "0.00",
          cuotas_sin_intereses: false,
          saldo_pendiente: "25.00",
          id_tipo_transaccion: 1,
          id_tipo_cuota: 1,
          id_metodo_pago: 10,
          id_categoria: 5,
          id_subcategoria: null,
          id_estado: 3,
          id_estado_registro: 8,
          descripcion: "Cobro recibido",
          pagocompartido: true,
          fecha_ultimo_pago: null,
          fecha_creacion: new Date("2026-06-10T12:00:00.000Z"),
        },
      ],
      9,
      [
        {
          id: 700,
          id_transaccion: 77,
          id_participante: 40,
          id_usuario_relacionado: null,
          monto: "0.00",
          monto_pagado: "0.00",
          interes_pagado: "0.00",
          interes_pendiente: "0.00",
          fecha_pago: null,
          fecha_programada: null,
          fecha_inicio_interes: null,
          numero_cuota: 1,
          total_cuotas: 1,
          id_metodo_pago: 10,
          id_estado: 3,
          fecha_creacion: new Date("2026-06-10T12:00:00.000Z"),
          id_tipo_transaccion: 1,
        },
        {
          id: 701,
          id_transaccion: 77,
          id_participante: 30,
          id_usuario_relacionado: 9,
          monto: "25.00",
          monto_pagado: "0.00",
          interes_pagado: "0.00",
          interes_pendiente: "0.00",
          fecha_pago: null,
          fecha_programada: null,
          fecha_inicio_interes: null,
          numero_cuota: 1,
          total_cuotas: 1,
          id_metodo_pago: 10,
          id_estado: 3,
          fecha_creacion: new Date("2026-06-10T12:00:00.000Z"),
          id_tipo_transaccion: 2,
        },
      ],
    );

    expect(response).toEqual([
      expect.objectContaining({
        id_transaccion: 77,
        es_propietario: false,
        id_usuario_origen: 1,
        enviado_por: "Raul Zepeda",
        titular: "Titular externo",
        participantes_detalle: [
          expect.objectContaining({
            id: 701,
            id_participante: 20,
            id_usuario_relacionado: 9,
            nombre_participante: "Mi participante titular",
            es_titular: false,
          }),
        ],
      }),
    ]);
  });

  it("usa el usuario creador de la transaccion para enviado_por", async () => {
    const detalleRepository = createRepositoryMock<DetalleTransaccion>();
    const formasPagoRepository = createRepositoryMock();
    const categoriasRepository = createRepositoryMock();
    const subcategoriasRepository = createRepositoryMock();
    const participantesRepository = createRepositoryMock();
    const estadosRepository = createRepositoryMock();
    const tiposRepository = createRepositoryMock();
    const usuariosRepository = createRepositoryMock();

    const service = new TransaccionesService(
      {} as never,
      createRepositoryMock<Transaccion>() as never,
      detalleRepository as never,
      formasPagoRepository as never,
      categoriasRepository as never,
      subcategoriasRepository as never,
      participantesRepository as never,
      estadosRepository as never,
      tiposRepository as never,
      usuariosRepository as never,
      {} as never,
    );
    const serviceInternals = service as any;

    formasPagoRepository.find.mockResolvedValue([
      {
        id_metodo: 10,
        nombre_metodo: "Tarjeta",
        calcula_interes: false,
        tasa_anual: null,
      },
    ]);
    tiposRepository.find.mockResolvedValue([{ id_tipo: 1, nombre: "Gasto" }]);
    categoriasRepository.find.mockResolvedValue([
      { id_categoria: 5, nombre_categoria: "Servicios" },
    ]);
    subcategoriasRepository.find.mockResolvedValue([]);
    estadosRepository.find.mockResolvedValue([
      { id_estado: 3, flag: "T", estado: "ACTIVO", nombre_estado: "PENDIENTE" },
      { id_estado: 8, flag: "R", estado: "ACTIVO", nombre_estado: "PENDIENTE" },
      {
        id_estado: 9,
        flag: "R",
        estado: "ACTIVO",
        nombre_estado: "COMPLETADO",
      },
    ]);
    usuariosRepository.find.mockResolvedValue([
      {
        id_usuario: 44,
        username: "creador.demo",
        nombre_completo: "Usuario Creador",
      },
    ]);
    participantesRepository.find.mockResolvedValue([
      {
        id_participante: 40,
        nombre_participante: "Titular externo",
      },
      {
        id_participante: 50,
        nombre_participante: "Otro participante",
      },
    ]);

    const response = await serviceInternals.buildDetailedResponses(
      [
        {
          id_transaccion: 90,
          id_usuario: 44,
          fecha: "2026-06-10",
          monto: "25.00",
          intereses: "0.00",
          cuotas_sin_intereses: false,
          saldo_pendiente: "25.00",
          id_tipo_transaccion: 1,
          id_tipo_cuota: 1,
          id_metodo_pago: 10,
          id_categoria: 5,
          id_subcategoria: null,
          id_estado: 3,
          id_estado_registro: 8,
          descripcion: "Cobro recibido",
          pagocompartido: true,
          fecha_ultimo_pago: null,
          fecha_creacion: new Date("2026-06-10T12:00:00.000Z"),
        },
      ],
      44,
      [
        {
          id: 800,
          id_transaccion: 90,
          id_participante: 40,
          id_usuario_relacionado: null,
          monto: "25.00",
          monto_pagado: "0.00",
          interes_pagado: "0.00",
          interes_pendiente: "0.00",
          fecha_pago: null,
          fecha_programada: null,
          fecha_inicio_interes: null,
          numero_cuota: 1,
          total_cuotas: 1,
          id_metodo_pago: 10,
          id_estado: 3,
          fecha_creacion: new Date("2026-06-10T12:00:00.000Z"),
          id_tipo_transaccion: 1,
        },
      ],
    );

    expect(response).toEqual([
      expect.objectContaining({
        id_transaccion: 90,
        id_usuario_origen: 44,
        enviado_por: "Usuario Creador",
        titular: "Titular externo",
      }),
    ]);
  });

  it("permite cambiar participantes y quitar al titular aunque existan cuotas con pagos aplicados", () => {
    const service = new TransaccionesService(
      {} as never,
      createRepositoryMock<Transaccion>() as never,
      createRepositoryMock<DetalleTransaccion>() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      {} as never,
    );
    const serviceInternals = service as any;

    const existingTransaccion = {
      fecha: "2026-06-01",
      monto: "100.00",
      intereses: "0.00",
      cuotas_sin_intereses: false,
      id_tipo_transaccion: 1,
      id_metodo_pago: 10,
      id_estado: 4,
      pagocompartido: true,
    } as Transaccion;
    const existingDetalles = [
      {
        id: 100,
        id_participante: 20,
        monto: "40.00",
        monto_pagado: "0.00",
        interes_pagado: "0.00",
        fecha_pago: null,
        fecha_programada: "2026-06-02",
        numero_cuota: 1,
        total_cuotas: 1,
        id_estado: 3,
      },
      {
        id: 200,
        id_participante: 30,
        monto: "30.00",
        monto_pagado: "30.00",
        interes_pagado: "0.00",
        fecha_pago: "2026-06-03",
        fecha_programada: "2026-06-03",
        numero_cuota: 1,
        total_cuotas: 2,
        id_estado: 5,
      },
      {
        id: 201,
        id_participante: 30,
        monto: "30.00",
        monto_pagado: "0.00",
        interes_pagado: "0.00",
        fecha_pago: null,
        fecha_programada: "2026-06-10",
        numero_cuota: 2,
        total_cuotas: 2,
        id_estado: 3,
      },
    ] as DetalleTransaccion[];
    const resolvedInput = {
      fecha: "2026-06-01",
      calcula_interes: false,
      cuotas_sin_intereses: false,
      titular_cuota_unica_pagada: false,
      pago_variable: false,
      fecha_inicio_interes: null,
      monto: 100,
      intereses: 0,
      id_tipo_transaccion: 1,
      id_tipo_cuota: 1,
      id_metodo_pago: 10,
      id_categoria: 5,
      id_subcategoria: null,
      id_estado: 4,
      descripcion: "Edicion",
      pagocompartido: true,
      cantidad_cuotas_titular: 1,
      cuotas_titular: [{ monto: 0, fecha_programada: "2026-06-02" }],
      participantes_detalle: [
        {
          id_participante: 31,
          monto: 70,
          porcentaje: null,
          cantidad_cuotas: 1,
          cuotas: [{ monto: 70, fecha_programada: "2026-06-20" }],
        },
      ],
    };

    expect(() =>
      serviceInternals.validateUpdateWithAppliedPayments(
        existingTransaccion,
        existingDetalles,
        20,
        resolvedInput,
      ),
    ).not.toThrow();
  });

  it("elimina cuotas pendientes removidas y crea nuevas cuotas al cambiar de participante", async () => {
    const service = new TransaccionesService(
      {} as never,
      createRepositoryMock<Transaccion>() as never,
      createRepositoryMock<DetalleTransaccion>() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      {} as never,
    );
    const serviceInternals = service as any;
    let nextId = 900;
    const manager = {
      create: jest.fn((_entity, value) => ({ ...value, id: nextId++ })),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      find: jest.fn().mockResolvedValue([
        { id_participante: 31, id_usuario_cuenta: 91, es_titular: false },
      ]),
      save: jest.fn().mockImplementation(async (_entity, value) => value),
    } as unknown as EntityManager;

    const existingDetalles = [
      {
        id: 100,
        id_usuario: 1,
        id_transaccion: 77,
        fecha_pago: null,
        fecha_programada: "2026-06-02",
        fecha_inicio_interes: null,
        interes_acumulado: "0.00",
        interes_pagado: "0.00",
        interes_pendiente: "0.00",
        fecha_ultimo_calculo: null,
        dias_interes: 0,
        id_participante: 20,
        id_usuario_relacionado: null,
        monto: "40.00",
        monto_pagado: "0.00",
        numero_cuota: 1,
        total_cuotas: 1,
        id_tipo_transaccion: 1,
        id_metodo_pago: 10,
        id_estado: 3,
        fecha_creacion: new Date("2026-06-01T10:00:00.000Z"),
      },
      {
        id: 200,
        id_usuario: 1,
        id_transaccion: 77,
        fecha_pago: "2026-06-03",
        fecha_programada: "2026-06-03",
        fecha_inicio_interes: null,
        interes_acumulado: "0.00",
        interes_pagado: "0.00",
        interes_pendiente: "0.00",
        fecha_ultimo_calculo: null,
        dias_interes: 0,
        id_participante: 30,
        id_usuario_relacionado: 90,
        monto: "30.00",
        monto_pagado: "30.00",
        numero_cuota: 1,
        total_cuotas: 2,
        id_tipo_transaccion: 2,
        id_metodo_pago: 10,
        id_estado: 5,
        fecha_creacion: new Date("2026-06-01T10:00:00.000Z"),
      },
      {
        id: 201,
        id_usuario: 1,
        id_transaccion: 77,
        fecha_pago: null,
        fecha_programada: "2026-06-10",
        fecha_inicio_interes: null,
        interes_acumulado: "0.00",
        interes_pagado: "0.00",
        interes_pendiente: "0.00",
        fecha_ultimo_calculo: null,
        dias_interes: 0,
        id_participante: 30,
        id_usuario_relacionado: 90,
        monto: "30.00",
        monto_pagado: "0.00",
        numero_cuota: 2,
        total_cuotas: 2,
        id_tipo_transaccion: 2,
        id_metodo_pago: 10,
        id_estado: 3,
        fecha_creacion: new Date("2026-06-01T10:00:00.000Z"),
      },
    ] as DetalleTransaccion[];
    const resolvedInput = {
      fecha: "2026-06-01",
      calcula_interes: false,
      cuotas_sin_intereses: false,
      titular_cuota_unica_pagada: false,
      pago_variable: false,
      fecha_inicio_interes: null,
      monto: 100,
      intereses: 0,
      id_tipo_transaccion: 1,
      id_tipo_cuota: 1,
      id_metodo_pago: 10,
      id_categoria: 5,
      id_subcategoria: null,
      id_estado: 4,
      descripcion: "Edicion",
      pagocompartido: true,
      cantidad_cuotas_titular: 1,
      cuotas_titular: [{ monto: 0, fecha_programada: "2026-06-02" }],
      participantes_detalle: [
        {
          id_participante: 31,
          monto: 70,
          porcentaje: null,
          cantidad_cuotas: 1,
          cuotas: [{ monto: 70, fecha_programada: "2026-06-20" }],
        },
      ],
    };

    const detalles = await serviceInternals.updateDetallesPreservingAppliedPayments(
      manager,
      existingDetalles,
      20,
      resolvedInput,
      3,
      5,
    );

    expect(detalles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 200,
          id_participante: 30,
          id_estado: 5,
          monto: "30.00",
          monto_pagado: "30.00",
        }),
        expect.objectContaining({
          id_participante: 31,
          id_usuario_relacionado: 91,
          id_estado: 3,
          monto: "70.00",
          numero_cuota: 1,
          total_cuotas: 1,
        }),
      ]),
    );
    expect(detalles).toHaveLength(2);
    expect(manager.delete).toHaveBeenCalledWith(DetalleTransaccion, { id: 100 });
    expect(manager.delete).toHaveBeenCalledWith(DetalleTransaccion, { id: 201 });
  });

  it("el endpoint anular elimina detalles y encabezado de la transaccion", async () => {
    const manager = {
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const dataSource = {
      transaction: jest.fn(
        async (callback: (managerArg: typeof manager) => Promise<void>) =>
          callback(manager),
      ),
    };

    const service = new TransaccionesService(
      dataSource as never,
      createRepositoryMock<Transaccion>() as never,
      createRepositoryMock<DetalleTransaccion>() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      {} as never,
    );

    jest.spyOn(service as any, "findOwnedTransaccion").mockResolvedValue({
      transaccion: { id_transaccion: 77, id_usuario: 1 },
      detalles: [],
      titularParticipante: { id_participante: 20 },
    });

    const response = await service.cancel(77, 1);

    expect(manager.delete).toHaveBeenNthCalledWith(1, DetalleTransaccion, {
      id_transaccion: 77,
    });
    expect(manager.delete).toHaveBeenNthCalledWith(2, Transaccion, {
      id_transaccion: 77,
      id_usuario: 1,
    });
    expect(response).toEqual({
      message: "La transaccion con id 77 fue eliminada",
      id_transaccion: 77,
    });
  });

  it.each([
    ["con intereses ya calculados", "2026-06-25", "2026-06-26"],
    ["sin intereses calculados", null, "2026-03-31"],
  ])("un pago parcial deja la cuota con lo pagado y pasa el saldo a otra cuota (%s)", async (_caso, ultimoCalculo, inicioSaldo) => {
    const manager = {
      create: jest.fn((_entity: unknown, value: object) => ({ ...value })),
      save: jest.fn(async (_entity: unknown, value: any) => {
        value.id ??= 2;
        return value;
      }),
    };
    const service = new TransaccionesService(
      {
        transaction: (callback: (value: typeof manager) => unknown) =>
          callback(manager),
      } as never,
      ...(Array.from({ length: 9 }, () => createRepositoryMock()) as [
        never, never, never, never, never, never, never, never, never,
      ]),
      { createCobroIngresadoNotificationsSafely: jest.fn() } as never,
    );
    const cuota = {
      id: 1,
      id_transaccion: 77,
      id_participante: 20,
      monto: "93.18",
      monto_pagado: "0.00",
      interes_acumulado: "5.60",
      interes_pagado: "0.00",
      interes_pendiente: "5.60",
      fecha_programada: "2026-03-31",
      fecha_inicio_interes: "2026-03-31",
      fecha_ultimo_calculo: ultimoCalculo,
      numero_cuota: 1,
      total_cuotas: 1,
      id_tipo_transaccion: 1,
      id_estado: 4,
    };
    const transaccion = {
      id_transaccion: 77,
      id_usuario: 1,
      monto: "93.18",
      id_tipo_transaccion: 1,
      id_tipo_cuota: 1,
      saldo_pendiente: "93.18",
    };
    const internals = service as any;
    const estados: Record<string, number> = {
      PAGADO: 1,
      "PAGO PARCIAL": 3,
      PENDIENTE: 4,
    };
    jest.spyOn(internals, "ensureNotAdmin").mockResolvedValue(undefined);
    jest.spyOn(internals, "findOneDetailed").mockResolvedValue({});
    jest
      .spyOn(internals, "findEstadoByFlagAndName")
      .mockImplementation(async (...args: unknown[]) => ({
        id_estado: estados[args[1] as string],
      }));
    jest.spyOn(internals, "findAccessibleTransaccion").mockResolvedValue({
      transaccion,
      detalles: [cuota],
      detallesCompletos: [cuota],
      isOwner: true,
    });

    await service.applyPagos(
      77,
      { pagos: [{ id_detalle: 1, monto: 8 }] } as never,
      1,
    );

    expect(cuota).toMatchObject({
      monto: "2.40",
      monto_pagado: "2.40",
      interes_acumulado: "5.60",
      interes_pagado: "5.60",
      interes_pendiente: "0.00",
      id_estado: 1,
      numero_cuota: 1,
      total_cuotas: 2,
    });
    expect(manager.create.mock.calls[0][1]).toMatchObject({
      monto: "90.78",
      monto_pagado: "0.00",
      fecha_inicio_interes: inicioSaldo,
      id_estado: 4,
      numero_cuota: 2,
      total_cuotas: 2,
    });
    expect(transaccion).toMatchObject({
      monto: "93.18",
      saldo_pendiente: "90.78",
      id_estado: 3,
    });
  });

  it.each([
    ["sin intereses, misma fecha", true, "2026-03-31", "2026-06-26"],
    ["sin intereses, fecha posterior", true, "2026-08-31", "2026-08-31"],
    ["con intereses", false, "2026-03-31", "2026-06-26"],
  ])("al editar no vuelve a cobrar intereses al saldo de un pago parcial (%s)", async (_caso, sinIntereses, programada, inicioSaldo) => {
    const service = new TransaccionesService(
      {} as never,
      ...(Array.from({ length: 9 }, () => createRepositoryMock()) as [
        never, never, never, never, never, never, never, never, never,
      ]),
      {} as never,
    );
    const cuota = (extra: object) => ({
      id_participante: 20,
      interes_pagado: "0.00",
      id_metodo_pago: 6,
      fecha_pago: null,
      fecha_ultimo_calculo: null,
      total_cuotas: 3,
      id_estado: 4,
      monto_pagado: "0.00",
      ...extra,
    });
    const detalles = [
      cuota({ id: 1, numero_cuota: 1, monto: "2.40", monto_pagado: "2.40", interes_pagado: "5.60", fecha_programada: "2026-03-31", fecha_inicio_interes: "2026-03-31", id_estado: 1 }),
      cuota({ id: 2, numero_cuota: 2, monto: "90.78", fecha_programada: "2026-03-31", fecha_inicio_interes: "2026-06-26" }),
      cuota({ id: 3, numero_cuota: 3, monto: "93.18", fecha_programada: "2026-04-30", fecha_inicio_interes: "2026-04-30" }),
    ];
    const manager = {
      save: jest.fn(async (_entity: unknown, value: unknown) => value),
    };

    await (service as any).updateDetallesPreservingAppliedPayments(
      manager,
      detalles,
      20,
      {
        id_tipo_transaccion: 1,
        id_metodo_pago: 6,
        id_estado: 3,
        fecha_inicio_interes: "2026-03-25",
        cuotas_sin_intereses: sinIntereses,
        cuotas_titular: [
          { monto: 2.4, fecha_programada: "2026-03-31" },
          { monto: 90.78, fecha_programada: programada },
          { monto: 93.18, fecha_programada: "2026-04-30" },
        ],
        participantes_detalle: [],
      },
      4,
      1,
    );

    expect((detalles[1] as any).fecha_inicio_interes).toBe(inicioSaldo);
    expect((detalles[2] as any).fecha_inicio_interes).toBe("2026-04-30");
  });

  it.each([
    ["conserva el inicio si no cambia nada", {}, false, 6, "2026-04-30", "2026-03-25"],
    ["una cuota agregada sigue su fecha programada", { fecha_inicio_interes: "2026-04-30" }, false, 6, "2026-05-15", "2026-05-15"],
    ["usa el inicio nuevo si cambia la fecha de la transaccion", {}, true, 6, "2026-04-30", "2026-04-01"],
    ["usa el inicio nuevo si cambia la forma de pago", {}, false, 7, "2026-04-30", "2026-04-01"],
  ])("al editar no pierde el interes acumulado de las cuotas pendientes: %s", async (_caso, extra, cambia, metodo, programada, esperado) => {
    const service = new TransaccionesService(
      {} as never,
      ...(Array.from({ length: 9 }, () => createRepositoryMock()) as [
        never, never, never, never, never, never, never, never, never,
      ]),
      {} as never,
    );
    const pagada = {
      id: 1, id_participante: 20, numero_cuota: 1, monto: "10.00", monto_pagado: "10.00",
      interes_pagado: "0.00", fecha_pago: "2026-03-31", fecha_programada: "2026-03-31",
      fecha_inicio_interes: "2026-03-25", id_metodo_pago: 6, id_estado: 1,
    };
    const pendiente = {
      id: 2, id_participante: 20, numero_cuota: 2, monto: "10.00", monto_pagado: "0.00",
      interes_pagado: "0.00", interes_pendiente: "1.50", fecha_pago: null,
      fecha_programada: "2026-04-30", fecha_inicio_interes: "2026-03-25",
      fecha_ultimo_calculo: "2026-06-25", id_metodo_pago: 6, id_estado: 4,
      ...extra,
    };

    await (service as any).updateDetallesPreservingAppliedPayments(
      { save: jest.fn(async (_entity: unknown, value: unknown) => value) },
      [pagada, pendiente],
      20,
      {
        id_tipo_transaccion: 1,
        id_metodo_pago: metodo,
        id_estado: 3,
        fecha_inicio_interes: "2026-04-01",
        cuotas_sin_intereses: false,
        cuotas_titular: [
          { monto: 10, fecha_programada: "2026-03-31" },
          { monto: 10, fecha_programada: programada },
        ],
        participantes_detalle: [],
      },
      4,
      1,
      false,
      cambia,
    );

    expect(pendiente).toMatchObject({
      fecha_inicio_interes: esperado,
      interes_pendiente: "1.50",
      id_metodo_pago: metodo,
    });
    expect(pagada.fecha_inicio_interes).toBe("2026-03-25");
  });

  describe("guardarPeriodicidad", () => {
    const guardar = async (dto: object, detalles: object[], anteriores?: Map<number, object>) => {
      const manager = { save: jest.fn() };
      await (Object.create(TransaccionesService.prototype) as any).guardarPeriodicidad(manager, detalles, dto, 1, anteriores);
      return manager;
    };

    it("guarda la de cada persona en todas sus cuotas", async () => {
      const detalles = [1, 1, 2, 2, 3].map((id_participante, index) => ({
        id_participante,
        fecha_programada: `2027-0${index + 1}-28`,
      }));
      const manager = await guardar(
        {
          id_tipo_periodicidad_titular: 1,
          dia_programado_titular: 18,
          // El dia solo aplica a dia fijo.
          participantes_detalle: [
            { id_participante: 2, id_tipo_periodicidad: 3, dia_programado: 9 },
          ],
        },
        detalles,
      );

      expect(
        detalles.map((d: any) => [d.id_participante, d.id_tipo_periodicidad, d.dia_programado]),
      ).toEqual([
        [1, 1, 18],
        [1, 1, 18],
        [2, 3, null],
        [2, 3, null],
        // Una sola cuota: pago unico.
        [3, 4, null],
      ]);
      expect(manager.save).toHaveBeenCalledTimes(1);
    });

    it("conserva la anterior si no se envia y la limpia con null", async () => {
      const anteriores = new Map([
        [1, { id_tipo_periodicidad: 2, dia_programado: null }],
        [2, { id_tipo_periodicidad: 1, dia_programado: 5 }],
      ]);
      const detalles = [1, 1, 2, 2].map((id_participante, index) => ({
        id_participante,
        fecha_programada: `2027-0${index + 1}-28`,
      }));
      await guardar({ id_tipo_periodicidad_titular: null }, detalles, anteriores);

      expect(
        detalles.map((d: any) => [d.id_tipo_periodicidad ?? null, d.dia_programado ?? null]),
      ).toEqual([[null, null], [null, null], [1, 5], [1, 5]]);
    });

    it("sigue siendo pago unico si un pago parcial partio la cuota y deja de serlo con mas fechas", async () => {
      const partida = [1, 1].map((id_participante) => ({
        id_participante,
        fecha_programada: "2027-01-31",
      }));
      await guardar({ id_tipo_periodicidad_titular: 1, dia_programado_titular: 30 }, partida);
      expect(partida.map((d: any) => d.id_tipo_periodicidad)).toEqual([4, 4]);

      const varias = ["2027-01-31", "2027-02-28"].map((fecha_programada) => ({
        id_participante: 1,
        id_tipo_periodicidad: 4,
        fecha_programada,
      }));
      await guardar({ id_tipo_periodicidad_titular: 4 }, varias);
      expect(varias.map((d) => d.id_tipo_periodicidad)).toEqual([null, null]);
    });
  });

  describe("ampliarCuotas", () => {
    const detalle = (extra: Partial<DetalleTransaccion>) =>
      ({
        id: 1,
        id_usuario: 1,
        id_transaccion: 77,
        id_participante: 20,
        monto: "10.00",
        monto_pagado: "10.00",
        interes_pagado: "0.00",
        interes_pendiente: "0.00",
        fecha_pago: "2026-11-05",
        fecha_programada: "2026-11-05",
        numero_cuota: 1,
        total_cuotas: 2,
        id_estado: 1,
        ...extra,
      }) as DetalleTransaccion;

    const setup = (
      detalles: DetalleTransaccion[],
      extra: Partial<Transaccion> = {},
    ) => {
      const manager = {
        create: jest.fn((_entity, value) => ({ ...value })),
        save: jest.fn(async (_entity, value) => value),
      };
      const service = new TransaccionesService(
        {
          transaction: jest.fn(async (callback: any) => callback(manager)),
        } as never,
        ...(Array.from({ length: 9 }, () => createRepositoryMock()) as [
          never, never, never, never, never, never, never, never, never,
        ]),
        { syncPagoAsignadoNotificationsSafely: jest.fn() } as never,
      );
      const internals = service as any;
      const transaccion = {
        id_transaccion: 77,
        monto: "20.00",
        id_tipo_transaccion: 1,
        id_tipo_cuota: 1,
        id_estado: 1,
        saldo_pendiente: "0.00",
        ...extra,
      } as Transaccion;
      jest.spyOn(internals, "ensureNotAdmin").mockResolvedValue(undefined);
      jest.spyOn(internals, "findOneDetailed").mockResolvedValue({});
      jest
        .spyOn(internals, "findOwnedTransaccion")
        .mockResolvedValue({ transaccion, detalles });
      jest
        .spyOn(internals, "findEstadoByFlagAndName")
        .mockImplementation(async (_flag, nombre) => ({
          id_estado: { PAGADO: 1, "PAGO PARCIAL": 3, PENDIENTE: 4 }[
            nombre as string
          ],
        }));
      return { service, manager, transaccion };
    };
    const nueva = {
      cuotas: [{ monto: 10, fecha_programada: "2027-01-05" }],
    };

    it.each([
      ["el titular solo", 20, []],
      [
        "un participante sin parte del titular",
        30,
        [detalle({ id: 9, monto: "0.00", monto_pagado: "0.00", fecha_pago: null })],
      ],
    ])("agrega cuotas al final para %s", async (_caso, idParticipante, resto) => {
      const pagadas = [
        detalle({ id: 1, id_participante: idParticipante }),
        detalle({
          id: 2,
          id_participante: idParticipante,
          numero_cuota: 2,
          fecha_programada: "2026-12-05",
        }),
      ];
      const { service, manager, transaccion } = setup([...pagadas, ...resto]);

      await service.ampliarCuotas(77, nueva, 1);

      expect(manager.create).toHaveBeenCalledTimes(1);
      expect(manager.create).toHaveBeenCalledWith(
        DetalleTransaccion,
        expect.objectContaining({
          id_participante: idParticipante,
          monto: "10.00",
          monto_pagado: "0.00",
          numero_cuota: 3,
          total_cuotas: 3,
          fecha_programada: "2027-01-05",
          id_estado: 4,
        }),
      );
      expect(pagadas[0]).toMatchObject({
        monto: "10.00",
        monto_pagado: "10.00",
        fecha_pago: "2026-11-05",
        total_cuotas: 3,
      });
      expect(transaccion).toMatchObject({
        monto: "30.00",
        saldo_pendiente: "10.00",
        id_estado: 3,
      });
    });

    it.each([
      ["hay dos personas", [detalle({}), detalle({ id: 2, id_participante: 30 })], {}],
      ["es pago variable", [detalle({})], { id_tipo_cuota: 2 }],
      ["esta anulada", [detalle({})], { id_estado: 2 }],
      ["la fecha no es posterior", [detalle({ fecha_programada: "2027-01-05" })], {}],
    ])("rechaza cuando %s", async (_caso, detalles, extra) => {
      const { service, manager } = setup(detalles, extra);

      await expect(service.ampliarCuotas(77, nueva, 1)).rejects.toThrow();
      expect(manager.save).not.toHaveBeenCalled();
    });

    it("rechaza sin cambios cuando la forma de pago es efectivo", async () => {
      const { service, manager } = setup([detalle({})]);
      (service as any).formasPagoRepository.findOne.mockResolvedValue({
        nombre_metodo: "Efectivo",
      });

      await expect(service.ampliarCuotas(77, nueva, 1)).rejects.toThrow("efectivo");
      expect(manager.save).not.toHaveBeenCalled();
    });
  });

  describe("pasarAlTitular", () => {
    const cuota = (extra: Partial<DetalleTransaccion>) =>
      ({
        id: 1,
        id_participante: 30,
        id_usuario_relacionado: 9,
        id_tipo_transaccion: 2,
        monto: "10.00",
        monto_pagado: "0.00",
        interes_pagado: "0.00",
        fecha_pago: null,
        fecha_programada: "2026-01-05",
        numero_cuota: 1,
        total_cuotas: 2,
        id_metodo_pago: 6,
        id_estado: 4,
        id_referencia_banco: null,
        nota: "x",
        ...extra,
      }) as DetalleTransaccion;

    const setup = (
      detalles: DetalleTransaccion[],
      extra: Partial<Transaccion> = {},
    ) => {
      const transaccion = {
        id_transaccion: 77,
        monto: "20.00",
        id_tipo_transaccion: 1,
        id_tipo_cuota: 1,
        id_estado: 4,
        pagocompartido: true,
        ...extra,
      } as Transaccion;
      const manager = {
        save: jest.fn(async (_entity, value) => value),
        find: jest.fn(async () => detalles),
        findOne: jest.fn(async () => transaccion),
        delete: jest.fn(),
      };
      const service = new TransaccionesService(
        {
          transaction: jest.fn(async (callback: any) => callback(manager)),
        } as never,
        ...(Array.from({ length: 9 }, () => createRepositoryMock()) as [
          never, never, never, never, never, never, never, never, never,
        ]),
        { syncPagoAsignadoNotificationsSafely: jest.fn() } as never,
      );
      const internals = service as any;
      jest.spyOn(internals, "ensureNotAdmin").mockResolvedValue(undefined);
      jest.spyOn(internals, "findOneDetailed").mockResolvedValue({});
      jest.spyOn(internals, "findOwnedTransaccion").mockResolvedValue({
        titularParticipante: { id_participante: 20 },
      });
      return { service, manager, transaccion };
    };

    it("pasa todo conservando el pago y quita la cuota en 0.00 del titular", async () => {
      const pagada = cuota({
        id: 1,
        monto_pagado: "10.00",
        fecha_pago: "2026-01-04",
        id_estado: 1,
        id_referencia_banco: "REF1",
      });
      const pendiente = cuota({
        id: 2,
        fecha_programada: "2026-02-05",
        numero_cuota: 2,
      });
      const vacia = cuota({
        id: 9,
        id_participante: 20,
        id_tipo_transaccion: 1,
        monto: "0.00",
      });
      const { service, manager, transaccion } = setup([vacia, pagada, pendiente]);

      await service.pasarAlTitular(77, { ids_detalle: [1, 2] }, 1);

      expect(pagada).toMatchObject({
        id: 1,
        id_participante: 20,
        id_usuario_relacionado: null,
        id_tipo_transaccion: 1,
        monto: "10.00",
        monto_pagado: "10.00",
        fecha_pago: "2026-01-04",
        id_estado: 1,
        id_metodo_pago: 6,
        id_referencia_banco: "REF1",
        nota: null,
      });
      expect(pendiente).toMatchObject({ id_participante: 20, numero_cuota: 2 });
      expect(manager.delete.mock.calls[0][1].id.value).toEqual([9]);
      expect(transaccion).toMatchObject({ monto: "20.00", pagocompartido: false });
    });

    it("pasa una sola cuota y renumera a ambas personas", async () => {
      const titular = cuota({
        id: 9,
        id_participante: 20,
        id_tipo_transaccion: 1,
        fecha_programada: "2026-02-05",
        total_cuotas: 1,
      });
      const primera = cuota({ id: 1 });
      const segunda = cuota({
        id: 2,
        fecha_programada: "2026-02-05",
        numero_cuota: 2,
      });
      const { service, manager, transaccion } = setup([titular, primera, segunda]);

      await service.pasarAlTitular(77, { ids_detalle: [1] }, 1);

      expect(primera).toMatchObject({ id_participante: 20, numero_cuota: 1, total_cuotas: 2 });
      expect(titular).toMatchObject({ numero_cuota: 2, total_cuotas: 2 });
      expect(segunda).toMatchObject({
        id_participante: 30,
        id_usuario_relacionado: 9,
        numero_cuota: 1,
        total_cuotas: 1,
        nota: "x",
      });
      expect(manager.delete).not.toHaveBeenCalled();
      expect(transaccion.pagocompartido).toBe(true);
    });

    it.each([
      ["cuotas que ya son del titular", { id_participante: 20 }, {}],
      ["pagos variables", {}, { id_tipo_cuota: 2 }],
      ["ingresos", {}, { id_tipo_transaccion: 2 }],
    ])("rechaza %s", async (_caso, detalle, transaccion) => {
      const { service, manager } = setup([cuota(detalle)], transaccion);

      await expect(
        service.pasarAlTitular(77, { ids_detalle: [1] }, 1),
      ).rejects.toThrow();
      expect(manager.save).not.toHaveBeenCalled();
    });
  });

  describe("renovarCuotas", () => {
    const cuota = (extra: Partial<DetalleTransaccion>) =>
      ({
        id: 1,
        id_usuario: 1,
        id_transaccion: 77,
        id_participante: 20,
        monto: "10.00",
        monto_pagado: "10.00",
        interes_pagado: "0.00",
        interes_pendiente: "0.00",
        numero_cuota: 1,
        total_cuotas: 1,
        id_tipo_transaccion: 1,
        id_metodo_pago: 6,
        id_estado: 1,
        ...extra,
      }) as DetalleTransaccion;

    const setup = (
      detalles: DetalleTransaccion[],
      extra: Partial<Transaccion> = {},
    ) => {
      const transaccion = {
        id_transaccion: 77,
        id_usuario: 1,
        fecha: "2026-01-05",
        monto: "10.00",
        id_tipo_transaccion: 1,
        id_tipo_cuota: 1,
        id_estado: 1,
        ...extra,
      } as Transaccion;
      const manager = {
        create: jest.fn((_entity, value) => ({ ...value })),
        save: jest.fn(async (_entity, value) => value),
        find: jest.fn(async () => detalles),
        findOne: jest.fn(async () => transaccion),
        query: jest.fn(async (_sql, params) => params[1].map(() => ({}))),
        delete: jest.fn(),
      };
      const service = new TransaccionesService(
        {
          transaction: jest.fn(async (callback: any) => callback(manager)),
        } as never,
        ...(Array.from({ length: 9 }, () => createRepositoryMock()) as [
          never, never, never, never, never, never, never, never, never,
        ]),
        { syncPagoAsignadoNotificationsSafely: jest.fn() } as never,
      );
      const internals = service as any;
      jest.spyOn(internals, "ensureNotAdmin").mockResolvedValue(undefined);
      jest.spyOn(internals, "findOneDetailed").mockResolvedValue({});
      jest.spyOn(internals, "findOwnedTransaccion").mockResolvedValue({});
      jest
        .spyOn(internals, "findEstadoByFlagAndName")
        .mockImplementation(async (_flag, nombre) => ({
          id_estado: nombre === "PAGADO" ? 1 : 4,
        }));
      const nuevas = () => manager.create.mock.calls.map(([, value]) => value);
      return { service, manager, transaccion, nuevas };
    };
    const fechas = ["2027-02-05", "2027-01-05"];

    it("archiva lo pagado y crea cuotas desde 1 para cada persona", async () => {
      const { service, manager, transaccion, nuevas } = setup([
        cuota({ id: 1 }),
        cuota({ id: 2, id_participante: 30, id_tipo_transaccion: 2, nota: "x" }),
      ]);

      await service.renovarCuotas(
        77,
        {
          fechas,
          montos: [
            { id_participante: 20, monto: 10 },
            { id_participante: 30, monto: 12.5 },
          ],
        },
        1,
      );

      expect(manager.query.mock.calls[0][1]).toEqual([77, [1, 2]]);
      expect(manager.delete).toHaveBeenCalledTimes(1);
      expect(
        nuevas().map((d) => [d.id_participante, d.numero_cuota, d.fecha_programada, d.monto, d.nota]),
      ).toEqual([
        [20, 1, "2027-01-05", "10.00", null],
        [20, 2, "2027-02-05", "10.00", null],
        [30, 1, "2027-01-05", "12.50", "x"],
        [30, 2, "2027-02-05", "12.50", "x"],
      ]);
      expect(transaccion).toMatchObject({
        id_transaccion: 77,
        fecha: "2027-01-05",
        monto: "45.00",
        saldo_pendiente: "45.00",
        id_estado: 4,
      });
    });

    it("en pagos variables crea las cuotas en 0.00 aunque se envien montos", async () => {
      const { service, transaccion, nuevas } = setup([cuota({})], {
        id_tipo_cuota: 2,
      });

      await service.renovarCuotas(
        77,
        { fechas, montos: [{ id_participante: 20, monto: 99 }] },
        1,
      );

      expect(nuevas().map((d) => d.monto)).toEqual(["0.00", "0.00"]);
      expect(transaccion.monto).toBe("0.00");
    });

    it("conserva la cuota en 0.00 del titular sin participacion", async () => {
      const { service, manager, nuevas } = setup([
        cuota({ id: 1, monto: "0.00", monto_pagado: "0.00", id_estado: 4 }),
        cuota({ id: 2, id_participante: 30 }),
      ]);

      await service.renovarCuotas(
        77,
        { fechas, montos: [{ id_participante: 30, monto: 10 }] },
        1,
      );

      expect(manager.query.mock.calls[0][1]).toEqual([77, [2]]);
      expect(nuevas().every((d) => d.id_participante === 30)).toBe(true);
    });

    const montos = [{ id_participante: 20, monto: 10 }];
    it.each([
      ["queda una cuota pendiente", [cuota({}), cuota({ id: 2, monto_pagado: "0.00", id_estado: 4 })], {}, montos],
      ["una cuota variable no tiene monto", [cuota({}), cuota({ id: 2, monto: "0.00", monto_pagado: "0.00", id_estado: 4 })], { id_tipo_cuota: 2 }, montos],
      ["es un ingreso", [cuota({})], { id_tipo_transaccion: 2 }, montos],
      ["esta anulada", [cuota({})], { id_estado: 2 }, montos],
      ["falta un monto", [cuota({})], {}, []],
    ])("rechaza sin cambios cuando %s", async (_caso, detalles, extra, m) => {
      const { service, manager } = setup(detalles, extra);

      await expect(
        service.renovarCuotas(77, { fechas, montos: m }, 1),
      ).rejects.toThrow();
      expect(manager.query).not.toHaveBeenCalled();
      expect(manager.delete).not.toHaveBeenCalled();
      expect(manager.save).not.toHaveBeenCalled();
    });

    it("rechaza sin cambios cuando la forma de pago es efectivo", async () => {
      const { service, manager } = setup([cuota({})]);
      (service as any).formasPagoRepository.findOne.mockResolvedValue({
        nombre_metodo: "Efectivo",
      });

      await expect(
        service.renovarCuotas(77, { fechas, montos }, 1),
      ).rejects.toThrow("efectivo");
      expect(manager.save).not.toHaveBeenCalled();
    });
  });

  it("los recordatorios incluyen cuotas lejanas y la proxima cuota de las que tienen vencidas", async () => {
    const transacciones = createRepositoryMock<any>();
    const detalles = createRepositoryMock<any>();
    transacciones.find.mockResolvedValue([
      { id_transaccion: 1, id_usuario: 1, descripcion: "Mixta" },
      { id_transaccion: 2, id_usuario: 1, descripcion: "Lejana" },
      { id_transaccion: 3, id_usuario: 1, descripcion: "Vencida" },
    ]);
    const cuota = (id_transaccion: number, fecha_programada: string) => ({
      id_transaccion,
      fecha_programada,
      id_usuario_relacionado: 1,
      id_estado: 4,
    });
    detalles.find.mockResolvedValueOnce([]).mockResolvedValueOnce([
      cuota(1, "2027-02-25"),
      cuota(1, "2026-11-25"),
      cuota(1, "2027-01-25"),
      cuota(1, "2026-12-25"),
      cuota(2, "2027-02-20"),
      cuota(3, "2026-10-25"),
    ]);
    const service = new TransaccionesService(
      {} as never,
      transacciones as never,
      detalles as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      createRepositoryMock() as never,
      {} as never,
    );
    jest
      .spyOn(service as any, "todayAsLocalIsoDate")
      .mockReturnValue("2026-12-30");

    expect(await service.findRecordatoriosPendientes(1)).toEqual([
      {
        id_transaccion: 3,
        descripcion: "Vencida",
        fecha_programada: "2026-10-25",
        proxima_fecha_programada: null,
        cuotas_vencidas: 1,
      },
      {
        id_transaccion: 1,
        descripcion: "Mixta",
        fecha_programada: "2026-11-25",
        proxima_fecha_programada: "2027-01-25",
        cuotas_vencidas: 2,
      },
      {
        id_transaccion: 2,
        descripcion: "Lejana",
        fecha_programada: "2027-02-20",
        proxima_fecha_programada: "2027-02-20",
        cuotas_vencidas: 0,
      },
    ]);
  });
});
