import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { createReadStream, promises as fs } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Catalog, Dataset } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { readUpload } from '../http/multipart';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { CatalogService } from '../catalog.service';

import API = Catalog.API;
const DatasetRidParam = new ZodPipe(Dataset.Rid);
const TransactionRidParam = new ZodPipe(Catalog.Transaction.Rid);

/** Mirrors Catalog.API in @quarry/shared. A job's runtime is a user here too: its token is its starter's, capped by its scope. */
@Controller('catalog/datasets')
export class CatalogController {

    constructor(
        private readonly catalog: CatalogService,
    ) {}

    @Get()
    async list(@CurrentPrincipal() principal: Principal.User): Promise<API.Dataset.List.Response> {
        return { datasets: await this.catalog.datasets.list(principal) };
    }

    @Post()
    async create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Dataset.Create.Request)) body: API.Dataset.Create.Request,
    ): Promise<API.Dataset.Create.Response> {
        return { dataset: await this.catalog.datasets.create(principal, body) };
    }

    /** A new dataset from a CSV or Parquet file (multipart). Declared before :rid so "upload" isn't read as a RID. */
    @Post('upload')
    async createFromFile(@CurrentPrincipal() principal: Principal.User, @Req() request: Request): Promise<API.Dataset.Upload.Response> {
        const { fields, file } = await readUpload(request, API.Dataset.Upload.NewFields);

        return this.catalog.createFromFile(principal, fields, file);
    }

    @Post(':rid/upload')
    async upload(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Req() request: Request,
    ): Promise<API.Dataset.Upload.Response> {
        const { fields, file } = await readUpload(request, API.Dataset.Upload.Fields);

        const schema = await this.catalog.upload(principal, rid, fields.mode, file);

        return {
            dataset: await this.catalog.datasets.get(principal, rid),
            schema,
        };
    }

    @Get(':rid/preview')
    preview(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Query(new ZodPipe(API.Dataset.Preview.Query)) query: API.Dataset.Preview.Query,
    ): Promise<API.Dataset.Preview.Response> {
        return this.catalog.datasets.preview(principal, rid, query.limit, query.sequence);
    }

    @Post(':rid/preview')
    @HttpCode(200)
    previewWithSchema(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Body(new ZodPipe(API.Dataset.PreviewWithSchema.Request)) body: API.Dataset.PreviewWithSchema.Request,
    ): Promise<API.Dataset.PreviewWithSchema.Response> {
        return this.catalog.views.preview(principal, rid, body.schema, body.limit);
    }

    @Get(':rid/files/preview')
    previewFile(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Query(new ZodPipe(API.Dataset.PreviewFile.Query)) query: API.Dataset.PreviewFile.Query,
    ): Promise<API.Dataset.PreviewFile.Response> {
        return this.catalog.datasets.previewFile(principal, rid, query.path, query.limit);
    }

    /** Parquet bytes, not JSON: types survive. The temp file goes once it's sent. */
    @Get(':rid/sample')
    async sample(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Query(new ZodPipe(API.Dataset.Sample.Query)) query: API.Dataset.Sample.Query,
        @Res() response: Response,
    ): Promise<void> {
        const sample = await this.catalog.datasets.sample(principal, rid, query.rows);

        response.setHeader('Content-Type', 'application/vnd.apache.parquet');
        response.setHeader('X-Quarry-Sequence', String(sample.sequence));

        try {
            await pipeline(createReadStream(sample.file), response);
        }
        finally {
            await fs.rm(sample.file, { force: true });
        }
    }

    @Get(':rid/schema/detected')
    async detectSchema(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
    ): Promise<API.Dataset.DetectSchema.Response> {
        return { schema: await this.catalog.views.detectSchema(principal, rid) };
    }

    @Put(':rid/schema')
    async setSchema(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Body(new ZodPipe(API.Dataset.SetSchema.Request)) body: API.Dataset.SetSchema.Request,
    ): Promise<API.Dataset.SetSchema.Response> {
        return { sequence: await this.catalog.views.set(principal, rid, body.schema) };
    }

    @Delete(':rid/schema')
    async removeSchema(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
    ): Promise<API.Dataset.RemoveSchema.Response> {
        return { sequence: await this.catalog.views.remove(principal, rid) };
    }

    @Get(':rid')
    async get(@CurrentPrincipal() principal: Principal.User, @Param('rid', DatasetRidParam) rid: Dataset.Rid): Promise<API.Dataset.Get.Response> {
        return { dataset: await this.catalog.datasets.get(principal, rid) };
    }

    /** An app opened the dataset's page: the dataset and its latest version, the open recorded (audit). */
    @Post(':rid/open')
    @HttpCode(200)
    async open(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Body(new ZodPipe(API.Dataset.Open.Request)) body: API.Dataset.Open.Request,
    ): Promise<API.Dataset.Open.Response> {
        return this.catalog.datasets.open(principal, rid, body.application);
    }

    @Get(':rid/transactions/latest')
    async getLatestTransaction(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
    ): Promise<API.Dataset.GetLatestTransaction.Response> {
        return { transaction: await this.catalog.datasets.getLatestTransaction(principal, rid) };
    }

    @Get(':rid/history')
    getHistory(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Query(new ZodPipe(API.Dataset.GetHistory.Query)) query: API.Dataset.GetHistory.Query,
    ): Promise<API.Dataset.GetHistory.Response> {
        return this.catalog.datasets.getHistory(principal, rid, query.offset, query.limit);
    }

    @Get(':rid/column-stats')
    getColumnStats(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
    ): Promise<API.Dataset.GetColumnStats.Response> {
        return this.catalog.datasets.getColumnStats(principal, rid);
    }

    // "latest": the branch's head.
    @Get(':rid/versions/:sequence')
    async version(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Param('sequence', new ZodPipe(API.Dataset.GetVersion.Sequence)) sequence: API.Dataset.GetVersion.Sequence,
    ): Promise<API.Dataset.GetVersion.Response> {
        return { version: await this.catalog.datasets.getVersion(principal, rid, sequence === 'latest' ? undefined : sequence) };
    }
}
