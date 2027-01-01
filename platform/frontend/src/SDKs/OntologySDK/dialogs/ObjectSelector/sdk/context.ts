import { createLocalSDKContext } from '@/SDKs/core/createLocalSDKContext'
import type { ObjectSelectorLocalSDK } from '.'

export const ObjectSelectorContext = createLocalSDKContext<ObjectSelectorLocalSDK>('ObjectSelector')
