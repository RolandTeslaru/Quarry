import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { CompiledQuery } from 'kysely';
import type { GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { ObjectDatabase } from '../../object.database';
import { rethrowQueryError } from '../../query/errors';
import { getGraphSchema } from '../../query/graph';
import type { Sources } from '../../query/joins';
import type { ConnectionQuery } from './traversal';

import Link    = Ontology.Link;
import OObject = Ontology.Object;

const MAX_MATCHES = 2_000;

interface LinkRow {
    query: number;
    row:   WayfinderRepository.Match;
}

@Injectable()
export class WayfinderRepository extends Repository<unknown> {

    protected override readonly connectionName = ObjectDatabase.connectionName;



    // ── Shared neighbors ─────────────────────────────────────────────────────────────────────────────────────────────

    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async getSharedNeighbors(
        principal:  Principal,
        sources:    Sources,
        queries:    ConnectionQuery[],
        startCount: number,
    ): Promise<WayfinderRepository.Matches> {

        if (!queries.length)
            return {
                rows:    [],
                partial: false,
            };

        const schema = getGraphSchema(this.trx, sources);
        const parameters: GQL.Compiler.Parameter[] = [];

        const branches = queries.map(({ query, hop }, index) => {
            const { text } = query.compile('postgres', schema, parameters);

            const source = parameters.push(hop.source);
            const target = parameters.push(hop.target);

            return `
                select ${index} as query, to_jsonb(m) as row,
                       $${source}::text as source, n0, $${target}::text as target, n1
                from (${text}) m
            `;
        });

        const count = parameters.push(startCount);

        // Intersect before the match limit. A key is unique only within its type.
        const text = `
            with connections as (
                ${branches.join(' union all ')}
            ), shared as (
                select target, n1
                from connections
                group by target, n1
                having count(distinct (source, n0)) = $${count}
            )
            select query, row from connections join shared using (target, n1)
        `;

        return this.getMatches(text, parameters);
    }



    // ── Saved links ──────────────────────────────────────────────────────────────────────────────────────────────────

    // Looks up only these: two busy objects could fill the limit before one that's saved.
    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async getSavedLinks(
        principal: Principal,
        sources:   Sources,
        queries:   ConnectionQuery[],
        links:     Link[],
    ): Promise<LinkRow[]> {

        if (!queries.length)
            return [];

        const schema = getGraphSchema(this.trx, sources);
        const parameters: GQL.Compiler.Parameter[] = [];

        const branches = queries.map(({ query, hop }, index) => {
            const { text } = query.compile('postgres', schema, parameters);

            // Match Link.getId in the link's own direction, even when both ends were selected.
            const type      = parameters.push(hop.linkTypeRid);
            const endpoints = hop.side === 'from' ? 'n0, n1' : 'n1, n0';

            let middle = 'null';
            let origin = 'null';

            if (hop.origin) {
                const side = parameters.push(hop.side);

                middle = 'n0';
                origin = `$${side}::text`;
            }
            else if (hop.intermediary) {
                middle = 'm0';
            }

            return `
                select ${index} as query, to_jsonb(m) as row,
                       array[$${type}::text, ${endpoints}, ${middle}, ${origin}] as id
                from (${text}) m
            `;
        });

        const keys = links.map(link => [
            link.linkTypeRid,
            OObject.getPrimaryKey(link.from),
            OObject.getPrimaryKey(link.to),
            link.intermediary && OObject.getPrimaryKey(link.intermediary.objectRid),
            link.intermediary?.side,
        ]);

        const saved = parameters.push(JSON.stringify(keys));

        return this.run<LinkRow>(`
            select distinct on (id) query, row
            from (${branches.join(' union all ')}) matches
            where to_jsonb(id) in (select jsonb_array_elements($${saved}::jsonb))
            order by id, query
        `, parameters);
    }



    // ── Matches ──────────────────────────────────────────────────────────────────────────────────────────────────────

    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async match(
        principal: Principal,
        sources:   Sources,
        queries:   GQL.Query[],
    ): Promise<WayfinderRepository.Matches> {

        if (!queries.length)
            return {
                rows:    [],
                partial: false,
            };

        const schema = getGraphSchema(this.trx, sources);
        const parameters: GQL.Compiler.Parameter[] = [];

        const branches = queries.map((query, index) => {
            const { text } = query.compile('postgres', schema, parameters);

            return `select ${index} as query, to_jsonb(match) as row from (${text}) match`;
        });

        return this.getMatches(branches.join(' union all '), parameters);
    }



    private async getMatches(text: string, parameters: GQL.Compiler.Parameter[]): Promise<WayfinderRepository.Matches> {

        const rows = await this.run<LinkRow>(`${text} limit ${MAX_MATCHES + 1}`, parameters);

        return {
            rows:    rows.slice(0, MAX_MATCHES),
            partial: rows.length > MAX_MATCHES,
        };
    }



    // ── Query execution ──────────────────────────────────────────────────────────────────────────────────────────────

    private async run<Row>(text: string, parameters: GQL.Compiler.Parameter[]): Promise<Row[]> {

        const query = CompiledQuery.raw(text, parameters) as CompiledQuery<Row>;

        const { rows } = await this.trx.executeQuery(query).catch(rethrowQueryError);

        return rows;
    }
}



export namespace WayfinderRepository {

    export type Match = Record<string, OObject.PK>;

    export interface Matches {
        rows:    LinkRow[];
        partial: boolean;
    }
}
