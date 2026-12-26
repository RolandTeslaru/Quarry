import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { createReadStream, promises as fs } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Dataset } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { readUpload } from '@quarry/platform-kernel/http/multipart';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { DatasetService } from '../dataset.service';

import API = Dataset.API;
const DatasetRidParam = new ZodPipe(Dataset.Rid);

/** Mirrors Dataset.API in @quarry/shared. A job's runtime is a user here too: its token is its starter's, capped by its scope. */
@Controller('catalog/datasets')
export class DatasetController {

    constructor(
        private readonly datasets: DatasetService,
    ) {}

    @Post('list')
    @HttpCode(200)
    async list(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.List.Request)) body: API.List.Request,
    ): Promise<API.List.Response> {
        return this.datasets.list(principal, body);
    }

    @Post()
    async create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Create.Request)) body: API.Create.Request,
    ): Promise<API.Create.Response> {
        return { dataset: await this.datasets.create(principal, body) };
    }

    /** A new dataset from a CSV or Parquet file (multipart). Declared before :rid so "upload" isn't read as a RID. */
    @Post('upload')
    async createFromFile(@CurrentPrincipal() principal: Principal.User, @Req() request: Request): Promise<API.Upload.Response> {
        const { fields, file } = await readUpload(request, API.Upload.NewFields);

        return this.datasets.createFromFile(principal, fields, file);
    }

    @Post(':rid/upload')
    async upload(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Req() request: Request,
    ): Promise<API.Upload.Response> {
        const { fields, file } = await readUpload(request, API.Upload.Fields);

        const { schema } = await this.datasets.upload(principal, rid, fields.mode, file);

        return {
            dataset: await this.datasets.get(principal, rid),
            schema,
        };
    }

    @Get(':rid/preview')
    public async preview(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Query(new ZodPipe(API.Preview.HttpQuery)) query: API.Preview.Query,
    ): Promise<API.Preview.Response> {

        const { schema, rows } = await this.datasets.preview(principal, rid, query);

        return {
            schema,
            rows,
        };
    }

    @Post(':rid/preview')
    @HttpCode(200)
    previewWithSchema(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Body(new ZodPipe(API.PreviewWithSchema.Request)) body: API.PreviewWithSchema.Request,
    ): Promise<API.PreviewWithSchema.Response> {
        return this.datasets.views.preview(principal, rid, body.schema, body.limit);
    }

    @Get(':rid/files/preview')
    previewFile(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Query(new ZodPipe(API.PreviewFile.Query)) query: API.PreviewFile.Query,
    ): Promise<API.PreviewFile.Response> {
        return this.datasets.previewFile(principal, rid, query.path, query.limit);
    }

    /** Parquet bytes, not JSON: types survive. The temp file goes once it's sent. */
    @Get(':rid/sample')
    async sample(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Query(new ZodPipe(API.Sample.Query)) query: API.Sample.Query,
        @Res() response: Response,
    ): Promise<void> {
        const sample = await this.datasets.sample(principal, rid, query.rows);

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
    ): Promise<API.DetectSchema.Response> {
        return { schema: await this.datasets.views.detectSchema(principal, rid) };
    }

    @Put(':rid/schema')
    async setSchema(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Body(new ZodPipe(API.SetSchema.Request)) body: API.SetSchema.Request,
    ): Promise<API.SetSchema.Response> {
        return { sequence: await this.datasets.views.set(principal, rid, body.schema) };
    }

    @Delete(':rid/schema')
    async removeSchema(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
    ): Promise<API.RemoveSchema.Response> {
        return { sequence: await this.datasets.views.remove(principal, rid) };
    }

    @Get(':rid')
    async get(@CurrentPrincipal() principal: Principal.User, @Param('rid', DatasetRidParam) rid: Dataset.Rid): Promise<API.Get.Response> {
        return { dataset: await this.datasets.get(principal, rid) };
    }

    /** An app opened the dataset's page: the dataset and its latest version, the open recorded (audit). */
    @Post(':rid/open')
    @HttpCode(200)
    async open(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Body(new ZodPipe(API.Open.Request)) body: API.Open.Request,
    ): Promise<API.Open.Response> {
        return this.datasets.open(principal, rid, body.application);
    }

    @Get(':rid/transactions/latest')
    async getLatestTransaction(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
    ): Promise<API.GetLatestTransaction.Response> {
        return { transaction: await this.datasets.getLatestTransaction(principal, rid) };
    }

    @Get(':rid/history')
    getHistory(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Query(new ZodPipe(API.GetHistory.Query)) query: API.GetHistory.Query,
    ): Promise<API.GetHistory.Response> {
        return this.datasets.getHistory(principal, rid, query.offset, query.limit);
    }

    @Get(':rid/column-stats')
    getColumnStats(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
    ): Promise<API.GetColumnStats.Response> {
        return this.datasets.getColumnStats(principal, rid);
    }

    // "latest": the branch's head.
    @Get(':rid/versions/:sequence')
    async version(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Param('sequence', new ZodPipe(API.GetVersion.Sequence)) sequence: API.GetVersion.Sequence,
    ): Promise<API.GetVersion.Response> {
        return { version: await this.datasets.getVersion(principal, rid, sequence === 'latest' ? undefined : sequence) };
    }
}
