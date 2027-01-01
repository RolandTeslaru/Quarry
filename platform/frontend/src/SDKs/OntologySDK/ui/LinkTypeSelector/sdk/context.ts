import { createLocalSDKContext } from '@/SDKs/core/createLocalSDKContext'
import type { LinkTypeSelectorLocalSDK } from '.'

export const LinkTypeSelectorContext = createLocalSDKContext<LinkTypeSelectorLocalSDK>('LinkTypeSelector')
