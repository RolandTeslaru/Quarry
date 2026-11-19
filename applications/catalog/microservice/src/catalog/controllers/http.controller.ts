import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { createReadStream, promises as fs } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Catalog, Dataset } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { readUpload } from '../../http/multipart';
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
        return { datasets: await this.catalog.list(principal) };
    }

    @Post()
    async create(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Dataset.Create.Request)) body: API.Dataset.Create.Request,
    ): Promise<API.Dataset.Create.Response> {
        return { dataset: await this.catalog.createDataset(principal, body) };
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

        const schema = await this.catalog.transaction.upload(principal, rid, fields.mode, file);

        return {
            dataset: await this.catalog.get(principal, rid),
            schema,
        };
    }

    @Get(':rid/preview')
    preview(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Query(new ZodPipe(API.Dataset.Preview.Query)) query: API.Dataset.Preview.Query,
    ): Promise<API.Dataset.Preview.Response> {
        return this.catalog.preview(principal, rid, query.limit);
    }

    @Post(':rid/preview')
    @HttpCode(200)
    previewWithSchema(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Body(new ZodPipe(API.Dataset.PreviewWithSchema.Request)) body: API.Dataset.PreviewWithSchema.Request,
    ): Promise<API.Dataset.PreviewWithSchema.Response> {
        return this.catalog.previewWithSchema(principal, rid, body.schema, body.limit);
    }

    /** Parquet bytes, not JSON: types survive. The temp file goes once it's sent. */
    @Get(':rid/sample')
    async sample(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Query(new ZodPipe(API.Dataset.Sample.Query)) query: API.Dataset.Sample.Query,
        @Res() response: Response,
    ): Promise<void> {
        const sample = await this.catalog.sample(principal, rid, query.rows);

        response.setHeader('Content-Type', 'application/vnd.apache.parquet');
        response.setHeader('X-Quarry-Sequence', String(sample.sequence));

        try {
            await pipeline(createReadStream(sample.file), response);
        }
        finally {
            await fs.rm(sample.file, { force: true });
        }
    }

    @Put(':rid/schema')
    async setSchema(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Body(new ZodPipe(API.Dataset.SetSchema.Request)) body: API.Dataset.SetSchema.Request,
    ): Promise<API.Dataset.SetSchema.Response> {
        return { sequence: await this.catalog.transaction.setSchema(principal, rid, body.schema) };
    }

    /** Each dataset's files at a version, as signed read URLs: a job's pinned inputs. */
    @Post('signed-read-urls')
    @HttpCode(200)
    async getSignedReadUrls(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Dataset.GetSignedReadUrls.Request)) body: API.Dataset.GetSignedReadUrls.Request,
    ): Promise<API.Dataset.GetSignedReadUrls.Response> {
        const datasets: API.Dataset.GetSignedReadUrls.Response['datasets'] = {};

        for (const datasetRid of Object.keys(body.versions) as Dataset.Rid[])
            datasets[datasetRid] = await this.catalog.getSignedReadUrls(principal, datasetRid, body.versions[datasetRid]);

        return { datasets };
    }

    @Get(':rid')
    async get(@CurrentPrincipal() principal: Principal.User, @Param('rid', DatasetRidParam) rid: Dataset.Rid): Promise<API.Dataset.Get.Response> {
        return { dataset: await this.catalog.get(principal, rid) };
    }

    /** An app opened the dataset's page: the dataset and its latest view, the open recorded (audit). */
    @Post(':rid/open')
    @HttpCode(200)
    async open(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Body(new ZodPipe(API.Dataset.Open.Request)) body: API.Dataset.Open.Request,
    ): Promise<API.Dataset.Open.Response> {
        return this.catalog.open(principal, rid, body.application);
    }

    @Post(':rid/transactions/:transactionRid/signed-write-url')
    @HttpCode(200)
    async getSignedWriteUrl(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Param('transactionRid', TransactionRidParam) transactionRid: Catalog.Transaction.Rid,
        @Body(new ZodPipe(API.Dataset.GetSignedWriteUrl.Request)) body: API.Dataset.GetSignedWriteUrl.Request,
    ): Promise<API.Dataset.GetSignedWriteUrl.Response> {
        return { url: await this.catalog.transaction.getSignedWriteUrl(principal, rid, transactionRid, body.filename) };
    }

    @Post(':rid/transactions/:transactionRid/files')
    @HttpCode(204)
    async registerFile(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Param('transactionRid', TransactionRidParam) transactionRid: Catalog.Transaction.Rid,
        @Body(new ZodPipe(API.Dataset.RegisterFile.Request)) body: API.Dataset.RegisterFile.Request,
    ): Promise<void> {
        await this.catalog.transaction.registerFile(principal, rid, transactionRid, body.filename, body.bytes);
    }

    @Get(':rid/transactions/latest')
    async getLatestTransaction(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
    ): Promise<API.Dataset.GetLatestTransaction.Response> {
        return { transaction: await this.catalog.getLatestTransaction(principal, rid) };
    }

    @Get(':rid/column-stats')
    getColumnStats(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
    ): Promise<API.Dataset.GetColumnStats.Response> {
        return this.catalog.getColumnStats(principal, rid);
    }

    @Get(':rid/view')
    async view(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', DatasetRidParam) rid: Dataset.Rid,
        @Query(new ZodPipe(API.Dataset.GetView.Query)) query: API.Dataset.GetView.Query,
    ): Promise<API.Dataset.GetView.Response> {
        return { view: await this.catalog.view(principal, rid, query.sequence) };
    }
}
