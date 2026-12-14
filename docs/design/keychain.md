# Keychain credentials

A credential is a Library resource. The [definition registry](../../libraries/integrations/definitions.ts)
collects credential templates from source definitions. A template describes the fields and validates values.
The [service](../../platform/kernel/services/Keychain/keychain.service.ts) encrypts values before storage.
Ordinary listing and metadata reads do not return the decrypted values.

## Using a credential

| Operation | Access |
| --- | --- |
| Find a credential | Discover |
| Attach it to a compatible source | Read on the credential, plus permission to create the source |
| Replace values or explicitly reveal them | Write on the credential |
| Grant or revoke access | Manage |

[Source creation](../../applications/data-connection/microservice/src/services/source/source.service.ts)
checks the template and grants Data Connection's account the required access. A probe requires read
on the source. A sync job requires write on the source. Data Connection retrieves the credential through
its account and supplies the connection to the connector process.

A transform that directly declares a credential receives its values in user code.
[Workspace publication](../../applications/code-workspace/microservice/src/services/publisher/publisher.service.ts)
therefore sets the credential input's required action to write. The
[runner](../../applications/code-workspace/microservice/src/services/forge-job-runner/forge-job-runner.service.ts)
calls `revealFromMap` when preparing the job. Keychain audits use and reveal separately.

## Configuration and API

Set `QUARRY_ENCRYPTION_KEY` once per workspace. Keep it with the workspace backup. The
[encryption implementation](../../libraries/shared/server/encryption.ts) reads the server configuration.
Replacing the key without re-encrypting existing values makes those values unreadable.

[HTTP routes](../../platform/server/src/services/Keychain/controllers/http.controller.ts) under
`/api/keychain` expose templates, credential creation and metadata, value replacement and explicit
reveal. Keep revealed values out of logs, query caches and shared frontend state.
