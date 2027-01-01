import { createLocalSDKContext } from '@/SDKs/core/createLocalSDKContext'
import type { ObjectFiltersLocalSDK } from '.'

export const ObjectFiltersContext = createLocalSDKContext<ObjectFiltersLocalSDK>('ObjectFilters')
