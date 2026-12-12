import type { Transaction } from 'kysely';
import { getCurrentResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import type { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';
import { mainDatabase } from '../pool';
import { getTransactionContext } from './transaction';



export abstract class Repository<Tables> {

    public readonly database = mainDatabase; // @Transactional's



    protected get trx(): Transaction<Tables> {
        return getTransactionContext().trx as Transaction<Tables>;
    }



    protected get resource(): LibraryDB.Resource.Row {
        return getCurrentResource();
    }
}
