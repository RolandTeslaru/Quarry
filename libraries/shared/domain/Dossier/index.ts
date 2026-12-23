import * as DossierMod  from "./Dossier"
import * as DocumentMod from "./Document"
import * as ApiMod      from "./api"

export namespace Dossier {

    export import Rid       = DossierMod.Dossier.Rid
    export import createRid = DossierMod.Dossier.createRid
    export import Schema    = DossierMod.Dossier.Schema
    export import Meta      = DossierMod.Dossier.Meta
    export import Document  = DocumentMod.Document
    export import API       = ApiMod.API
}
export type Dossier = DossierMod.Dossier
