import { NotificacionesService } from './notificaciones.service';

describe('NotificacionesService: borrar leidas', () => {
  const createService = () => {
    const repository = {
      delete: jest.fn().mockResolvedValue({ affected: 3 }),
      find: jest.fn().mockResolvedValue([
        { id_notificacion: 5, id_transaccion: 77, titulo: 'Deuda cancelada' },
        { id_notificacion: 6, id_transaccion: null, titulo: 'Deuda cancelada' },
      ]),
      countBy: jest.fn().mockResolvedValue(3),
      manager: {
        getRepository: () => ({
          find: jest.fn().mockResolvedValue([{ id_usuario: 1 }]),
        }),
      },
    };
    const service = new NotificacionesService(
      { query: jest.fn() } as never,
      repository as never,
    );

    return { service, repository };
  };

  it('borra solo las leidas, de todos los usuarios', async () => {
    const { service, repository } = createService();

    await service.deleteLeidasSafely();

    expect(repository.delete.mock.calls).toEqual([[{ leida: true }]]);
  });

  it('el administrador consulta y borra desde el mantenimiento', async () => {
    const { service, repository } = createService();

    await expect(service.countLeidas(1)).resolves.toEqual({ total: 3 });
    await expect(service.deleteLeidas(1)).resolves.toEqual({ eliminadas: 3 });
    expect(repository.delete).toHaveBeenCalledWith({ leida: true });
  });

  it('otro usuario no puede usar el mantenimiento', async () => {
    const { service, repository } = createService();

    await expect(service.countLeidas(9)).rejects.toThrow('Solo el administrador');
    await expect(service.deleteLeidas(9)).rejects.toThrow('Solo el administrador');
    expect(repository.delete).not.toHaveBeenCalled();
  });

  it('el aviso de deuda cancelada es corto', async () => {
    const { service } = createService();
    const manager = {
      delete: jest.fn(),
      find: jest
        .fn()
        .mockResolvedValue([{ id_participante: 30, nombre_participante: 'Raul' }]),
      create: jest.fn((_entity: unknown, value: unknown) => value),
      save: jest.fn(),
    };

    await service.createPagoRecibidoNotifications(manager as never, {
      idUsuarioOrigen: 9,
      idUsuarioDestino: 1,
      idTransaccion: 77,
      descripcion: 'Seguro',
      fecha: '2026-12-28',
      ultimaCuotaPagada: true,
      deudaCancelada: true,
      detalles: [{ id_participante: 30, monto: 60 }],
    });

    expect(manager.save.mock.calls[0][1]).toMatchObject({
      tipo: 'DEUDA_CANCELADA',
      titulo: 'Deuda cancelada',
      mensaje: 'Raul pago su ultima cuota de Seguro ($60.00).',
    });
  });

  it('lista las acciones pendientes solo de avisos sin leer del usuario', async () => {
    const { service, repository } = createService();

    await expect(service.findAccionesPendientes(1)).resolves.toEqual([
      { id_notificacion: 5, id_transaccion: 77 },
    ]);
    expect(repository.find).toHaveBeenCalledWith({
      where: [
        { id_usuario_destino: 1, leida: false, tipo: 'DEUDA_CANCELADA' },
        { id_usuario_destino: 1, leida: false, titulo: 'Ultima cuota pagada' },
      ],
    });
  });

  it('un fallo al borrar no interrumpe el calculo de intereses', async () => {
    const { service, repository } = createService();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    repository.delete.mockRejectedValue(new Error('sin conexion'));

    await expect(service.deleteLeidasSafely()).resolves.toBeUndefined();
  });
});
