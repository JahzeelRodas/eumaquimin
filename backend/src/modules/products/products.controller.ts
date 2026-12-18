import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';
import { sendExcelResponse } from '../../common/excel/excel-export.util';

import {
  CatalogQueryDto,
  CreateBarcodeDto,
  CreateBrandDto,
  CreateCategoryDto,
  CreateProductDto,
  CreateUnitDto,
  CreateVariantDto,
  UpdateBrandDto,
  UpdateCategoryDto,
  UpdateProductDto,
  UpdateUnitDto,
  UpdateVariantDto,
} from './dto/products.dto';
import { ProductsService } from './products.service';

@ApiTags('catálogo de productos')
@ApiBearerAuth()
@Controller()
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  // ===========================================================================
  // CATEGORÍAS
  // ===========================================================================

  @Get('categories')
  @RequirePermissions('products.category.read')
  @ApiOperation({ summary: 'Lista categorías y subcategorías' })
  findCategories(@Query() query: CatalogQueryDto) {
    return this.productsService.findCategories(query);
  }

  @Get('categories/export')
  @RequirePermissions('products.category.read')
  @ApiOperation({ summary: 'Exporta las categorías a Excel' })
  async exportCategories(
    @Query() query: CatalogQueryDto,
    @Res() response: Response,
  ) {
    sendExcelResponse(
      response,
      await this.productsService.exportCategories(query),
    );
  }

  @Get('categories/:id')
  @RequirePermissions('products.category.read')
  @ApiOperation({ summary: 'Consulta una categoría' })
  findCategory(@Param('id') id: string) {
    return this.productsService.findCategoryById(id);
  }

  @Post('categories')
  @RequirePermissions('products.category.create')
  @ApiOperation({ summary: 'Registra una categoría' })
  createCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCategoryDto,
    @Req() request: Request,
  ) {
    return this.productsService.createCategory(user, dto, requestMeta(request));
  }

  @Patch('categories/:id')
  @RequirePermissions('products.category.update')
  @ApiOperation({ summary: 'Actualiza una categoría' })
  updateCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
    @Req() request: Request,
  ) {
    return this.productsService.updateCategory(user, id, dto, requestMeta(request));
  }

  @Delete('categories/:id')
  @RequirePermissions('products.category.delete')
  @ApiOperation({ summary: 'Elimina lógicamente una categoría' })
  deleteCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() request: Request,
  ) {
    return this.productsService.deleteCategory(user, id, requestMeta(request));
  }

  // ===========================================================================
  // MARCAS
  // ===========================================================================

  @Get('brands')
  @RequirePermissions('products.brand.read')
  @ApiOperation({ summary: 'Lista marcas' })
  findBrands(@Query() query: CatalogQueryDto) {
    return this.productsService.findBrands(query);
  }

  @Get('brands/export')
  @RequirePermissions('products.brand.read')
  @ApiOperation({ summary: 'Exporta las marcas a Excel' })
  async exportBrands(
    @Query() query: CatalogQueryDto,
    @Res() response: Response,
  ) {
    sendExcelResponse(
      response,
      await this.productsService.exportBrands(query),
    );
  }

  @Get('brands/:id')
  @RequirePermissions('products.brand.read')
  @ApiOperation({ summary: 'Consulta una marca' })
  findBrand(@Param('id') id: string) {
    return this.productsService.findBrandById(id);
  }

  @Post('brands')
  @RequirePermissions('products.brand.create')
  @ApiOperation({ summary: 'Registra una marca' })
  createBrand(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateBrandDto,
    @Req() request: Request,
  ) {
    return this.productsService.createBrand(user, dto, requestMeta(request));
  }

  @Patch('brands/:id')
  @RequirePermissions('products.brand.update')
  @ApiOperation({ summary: 'Actualiza una marca' })
  updateBrand(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateBrandDto,
    @Req() request: Request,
  ) {
    return this.productsService.updateBrand(user, id, dto, requestMeta(request));
  }

  @Delete('brands/:id')
  @RequirePermissions('products.brand.delete')
  @ApiOperation({ summary: 'Elimina lógicamente una marca' })
  deleteBrand(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() request: Request,
  ) {
    return this.productsService.deleteBrand(user, id, requestMeta(request));
  }

  // ===========================================================================
  // UNIDADES DE MEDIDA
  // ===========================================================================

  @Get('units')
  @RequirePermissions('products.uom.read')
  @ApiOperation({ summary: 'Lista unidades de medida' })
  findUnits(@Query() query: CatalogQueryDto) {
    return this.productsService.findUnits(query);
  }

  @Get('units/export')
  @RequirePermissions('products.uom.read')
  @ApiOperation({ summary: 'Exporta las unidades de medida a Excel' })
  async exportUnits(
    @Query() query: CatalogQueryDto,
    @Res() response: Response,
  ) {
    sendExcelResponse(
      response,
      await this.productsService.exportUnits(query),
    );
  }

  @Get('units/:id')
  @RequirePermissions('products.uom.read')
  @ApiOperation({ summary: 'Consulta una unidad de medida' })
  findUnit(@Param('id') id: string) {
    return this.productsService.findUnitById(id);
  }

  @Post('units')
  @RequirePermissions('products.uom.create')
  @ApiOperation({ summary: 'Registra una unidad de medida' })
  createUnit(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateUnitDto,
    @Req() request: Request,
  ) {
    return this.productsService.createUnit(user, dto, requestMeta(request));
  }

  @Patch('units/:id')
  @RequirePermissions('products.uom.update')
  @ApiOperation({ summary: 'Actualiza una unidad de medida' })
  updateUnit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateUnitDto,
    @Req() request: Request,
  ) {
    return this.productsService.updateUnit(user, id, dto, requestMeta(request));
  }

  // ===========================================================================
  // PRODUCTOS
  // ===========================================================================

  @Get('products')
  @RequirePermissions('products.product.read')
  @ApiOperation({ summary: 'Lista productos del catálogo' })
  findProducts(@Query() query: CatalogQueryDto) {
    return this.productsService.findProducts(query);
  }

  @Get('products/export')
  @RequirePermissions('products.product.read')
  @ApiOperation({ summary: 'Exporta el catálogo de productos a Excel' })
  async exportProducts(
    @Query() query: CatalogQueryDto,
    @Res() response: Response,
  ) {
    sendExcelResponse(
      response,
      await this.productsService.exportProducts(query),
    );
  }

  @Get('products/:id')
  @RequirePermissions('products.product.read')
  @ApiOperation({ summary: 'Consulta un producto con sus variantes' })
  findProduct(@Param('id') id: string) {
    return this.productsService.findProductById(id);
  }

  @Post('products')
  @RequirePermissions('products.product.create')
  @ApiOperation({ summary: 'Registra un producto' })
  createProduct(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProductDto,
    @Req() request: Request,
  ) {
    return this.productsService.createProduct(user, dto, requestMeta(request));
  }

  @Patch('products/:id')
  @RequirePermissions('products.product.update')
  @ApiOperation({ summary: 'Actualiza un producto' })
  updateProduct(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
    @Req() request: Request,
  ) {
    return this.productsService.updateProduct(user, id, dto, requestMeta(request));
  }

  @Patch('products/:id/status')
  @RequirePermissions('products.product.update')
  @ApiOperation({ summary: 'Activa o desactiva un producto' })
  changeProductStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('isActive') isActive: boolean,
    @Req() request: Request,
  ) {
    return this.productsService.changeProductStatus(
      user,
      id,
      isActive,
      requestMeta(request),
    );
  }

  // ===========================================================================
  // VARIANTES
  // ===========================================================================

  @Get('products/:productId/variants')
  @RequirePermissions('products.variant.read')
  @ApiOperation({ summary: 'Lista variantes de un producto' })
  findVariants(
    @Param('productId') productId: string,
    @Query() query: CatalogQueryDto,
  ) {
    return this.productsService.findVariants(productId, query);
  }

  @Post('products/:productId/variants')
  @RequirePermissions('products.variant.create')
  @ApiOperation({ summary: 'Registra una variante de producto' })
  createVariant(
    @CurrentUser() user: AuthenticatedUser,
    @Param('productId') productId: string,
    @Body() dto: CreateVariantDto,
    @Req() request: Request,
  ) {
    return this.productsService.createVariant(
      user,
      productId,
      dto,
      requestMeta(request),
    );
  }

  @Patch('variants/:id')
  @RequirePermissions('products.variant.update')
  @ApiOperation({ summary: 'Actualiza una variante' })
  updateVariant(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateVariantDto,
    @Req() request: Request,
  ) {
    return this.productsService.updateVariant(user, id, dto, requestMeta(request));
  }

  @Delete('variants/:id')
  @RequirePermissions('products.variant.update')
  @ApiOperation({ summary: 'Desactiva lógicamente una variante sin historial' })
  deleteVariant(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() request: Request,
  ) {
    return this.productsService.deleteVariant(user, id, requestMeta(request));
  }

  // ===========================================================================
  // CÓDIGOS DE BARRAS
  // ===========================================================================

  @Post('variants/:variantId/barcodes')
  @RequirePermissions('products.barcode.create')
  @ApiOperation({ summary: 'Asocia un código de barras a una variante' })
  createBarcode(
    @CurrentUser() user: AuthenticatedUser,
    @Param('variantId') variantId: string,
    @Body() dto: CreateBarcodeDto,
    @Req() request: Request,
  ) {
    return this.productsService.createBarcode(
      user,
      variantId,
      dto,
      requestMeta(request),
    );
  }

  @Delete('barcodes/:id')
  @RequirePermissions('products.barcode.delete')
  @ApiOperation({ summary: 'Retira un código de barras' })
  deleteBarcode(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() request: Request,
  ) {
    return this.productsService.deleteBarcode(user, id, requestMeta(request));
  }
}

