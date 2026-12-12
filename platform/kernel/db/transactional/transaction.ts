import { InternalServerErrorException } from '@nestjs/common';
import { ClsPluginTransactional, TransactionHost, type TransactionalAdapter } from '@nestjs-cls/transactional';
import { TransactionalAdapterKysely, type KyselyTransactionOptions } from '@nestjs-cls/transactional-adapter-kysely';
import { Kysely } from 'kysely';
import { TransactionCallbacks } from './callbacks';
import { PrincipalScope, setPrincipal } from './principal-scope';

type Adapter = TransactionalAdapter<Kysely<unknown>, Kysely<unknown>, KyselyTransactionOptions>;



export function transactionPlugin(connect: () => Kysely<unknown>, connectionName?: string): ClsPluginTransactional {

    const kysely = new TransactionalAdapterKysely<unknown>({ kyselyInstanceToken: Kysely });

    const adapter: Adapter = {
        ...kysely,
        optionsFactory(connection) {

            const transactions = kysely.optionsFactory(connection);

            return {
                ...transactions,

                // Falling back to the pool would run a repository query as the schema owner.
                getFallbackInstance() {
                    throw new InternalServerErrorException('No open transaction — is the method missing @Transactional?');
                },

                wrapWithTransaction(options, work, setClient) {

                    const callbacks = new TransactionCallbacks();

                    const run = async () => {

                        PrincipalScope.open(connectionName);

                        // A service transaction starts without a user, never with the pool owner's privileges.
                        if (!connectionName)
                            await setPrincipal(TransactionHost.getInstance<TransactionalAdapterKysely<unknown>>().tx);

                        return work();
                    };

                    return callbacks.run(call => transactions.wrapWithTransaction(options, call, setClient), run);
                },

                wrapWithNestedTransaction(options, work, setClient, client) {

                    const callbacks = TransactionCallbacks.forSavepoint();

                    return callbacks.run(
                        call => transactions.wrapWithNestedTransaction(options, call, setClient, client),
                        work,
                    );
                },
            };
        },
    };

    const plugin = new ClsPluginTransactional({
        adapter,
        connectionName,
    });

    plugin.providers.push({
        provide:    Kysely,
        useFactory: connect,
    });

    return plugin;
}
