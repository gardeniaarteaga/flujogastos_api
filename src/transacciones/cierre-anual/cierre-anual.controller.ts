import { BadRequestException, Body, Controller, Get, Headers, Post, Query } from '@nestjs/common';

import { CierreAnualService } from './cierre-anual.service';
import { EjecutarCierreAnualDto } from './dto/ejecutar-cierre-anual.dto';

/**
 * Cierre anual: vista previa, consolidado existente y ejecucion del cierre.
 * Exclusivo del administrador y abarca a todos los usuarios; el id de la
 * sesion solo se usa para validar el rol.
 */
@Controller('cierre-anual')
export class CierreAnualController {
  constructor(private readonly cierreAnualService: CierreAnualService) {}

  @Get('preview')
  preview(
    @Headers('x-user-id') authenticatedUserId?: string,
    @Query('id_usuario') idUsuario?: string,
    @Query('anio') anio?: string,
  ) {
    return this.cierreAnualService.preview(
      this.parseAnio(anio),
      this.resolveIdUsuario(authenticatedUserId, idUsuario),
    );
  }

  @Get('preview/detalle')
  previewDetalle(
    @Headers('x-user-id') authenticatedUserId?: string,
    @Query('id_usuario') idUsuario?: string,
    @Query('anio') anio?: string,
    @Query('id_usuario_fila') idUsuarioFila?: string,
    @Query('id_participante') idParticipante?: string,
    @Query('id_tipo_transaccion') idTipoTransaccion?: string,
    @Query('id_metodo_pago') idMetodoPago?: string,
  ) {
    return this.cierreAnualService.previewDetalle(
      this.parseAnio(anio),
      {
        id_usuario: this.parseEntero(idUsuarioFila, 'id_usuario_fila'),
        id_participante: this.parseEntero(idParticipante, 'id_participante'),
        id_tipo_transaccion: this.parseEntero(idTipoTransaccion, 'id_tipo_transaccion'),
        id_metodo_pago: this.parseEntero(idMetodoPago, 'id_metodo_pago', true),
      },
      this.resolveIdUsuario(authenticatedUserId, idUsuario),
    );
  }

  /** Consolida y BORRA las transacciones totalmente pagadas del anio. Irreversible. */
  @Post('ejecutar')
  ejecutar(
    @Body() dto: EjecutarCierreAnualDto,
    @Headers('x-user-id') authenticatedUserId?: string,
    @Query('id_usuario') idUsuario?: string,
  ) {
    return this.cierreAnualService.ejecutar(
      dto,
      this.resolveIdUsuario(authenticatedUserId, idUsuario),
    );
  }

  @Get('consolidado')
  findConsolidado(
    @Headers('x-user-id') authenticatedUserId?: string,
    @Query('id_usuario') idUsuario?: string,
    @Query('anio') anio?: string,
  ) {
    return this.cierreAnualService.findConsolidado(
      this.parseAnio(anio),
      this.resolveIdUsuario(authenticatedUserId, idUsuario),
    );
  }

  /**
   * Reporte anual (cualquier rol, solo lectura). Usa SIEMPRE el usuario de la
   * sesion (header x-user-id); se ignora cualquier id_usuario en la URL. El
   * administrador ve a todos y puede elegir uno con id_usuario_filtro.
   */
  @Get('reporte')
  reporte(
    @Headers('x-user-id') authenticatedUserId?: string,
    @Query('anio') anio?: string,
    @Query('id_usuario_filtro') idUsuarioFiltro?: string,
  ) {
    return this.cierreAnualService.reporteAnual(
      this.parseAnio(anio),
      this.resolveIdUsuario(authenticatedUserId),
      this.parseFiltroUsuario(idUsuarioFiltro),
    );
  }

  @Get('reporte/detalle')
  reporteDetalle(
    @Headers('x-user-id') authenticatedUserId?: string,
    @Query('anio') anio?: string,
    @Query('id_usuario_fila') idUsuarioFila?: string,
    @Query('id_participante') idParticipante?: string,
    @Query('id_tipo_transaccion') idTipoTransaccion?: string,
    @Query('id_metodo_pago') idMetodoPago?: string,
    @Query('id_usuario_filtro') idUsuarioFiltro?: string,
  ) {
    return this.cierreAnualService.reporteAnualDetalle(
      this.parseAnio(anio),
      {
        id_usuario: this.parseEntero(idUsuarioFila, 'id_usuario_fila'),
        id_participante: this.parseEntero(idParticipante, 'id_participante'),
        id_tipo_transaccion: this.parseEntero(idTipoTransaccion, 'id_tipo_transaccion'),
        id_metodo_pago: this.parseEntero(idMetodoPago, 'id_metodo_pago', true),
      },
      this.resolveIdUsuario(authenticatedUserId),
      this.parseFiltroUsuario(idUsuarioFiltro),
    );
  }

  private parseAnio(anio?: string): number {
    if (!anio?.trim()) {
      return new Date().getFullYear();
    }

    const parsedValue = Number(anio);

    if (!Number.isInteger(parsedValue)) {
      throw new BadRequestException('El anio debe ser un entero');
    }

    return parsedValue;
  }

  private parseFiltroUsuario(value?: string): number | null {
    return value?.trim() ? this.parseEntero(value, 'id_usuario_filtro') : null;
  }

  private parseEntero(value: string | undefined, campo: string, permitirCero = false): number {
    const parsedValue = Number(value);
    const minimo = permitirCero ? 0 : 1;

    if (!value?.trim() || !Number.isInteger(parsedValue) || parsedValue < minimo) {
      throw new BadRequestException(`El ${campo} debe ser un entero valido`);
    }

    return parsedValue;
  }

  private resolveIdUsuario(authenticatedUserId?: string, queryUserId?: string): number {
    const value = queryUserId?.trim() || authenticatedUserId?.trim();

    if (!value) {
      throw new BadRequestException('El id_usuario es obligatorio');
    }

    const parsedValue = Number(value);

    if (!Number.isInteger(parsedValue) || parsedValue <= 0) {
      throw new BadRequestException('El id_usuario debe ser un entero positivo');
    }

    return parsedValue;
  }
}
