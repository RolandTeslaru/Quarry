import { SDK } from '@quarry/standard-ui/SDKs/SDKManager'
import { cancelSessionRequests } from './api'

// Auth ends a session: it calls here, then resets itself.
const SESSION_OWNER = 'Auth'

/**
 * A session's end: its requests canceled, then every SDK resolved so far reset, read from SDKManager's
 * instances. An app's SDK that was never loaded holds nothing, so nothing here imports one.
 */
export function cleanupSDKs(): void {
    cancelSessionRequests()
    SDK.cleanup({ except: [SESSION_OWNER] })
}
