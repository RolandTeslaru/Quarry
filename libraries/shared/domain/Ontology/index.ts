import * as OntologyMod     from "./Ontology"
import * as ObjectTypeMod   from "./ObjectType"
import * as ObjectMod       from "./Object"
import * as PropertyMod     from "./Property"
import * as LinkTypeMod     from "./LinkType"
import * as ActionTypeMod   from "./ActionType"
import * as EditMod         from "./Edit"
import * as ValidationMod   from "./Validation"
import * as NamingMod       from "./Naming"
import * as HolocronMod     from "./Holocron"
import * as HolocronEventListenerMod from "./HolocronEventListener"
import * as ApiMod          from "./api"

/** Quarry's model of the world on top of datasets: its types (docs/design/ontology.md). One ontology per deployment. */
export namespace Ontology {
    export import Rid         = OntologyMod.Ontology.Rid
    export import DEFAULT_RID = OntologyMod.Ontology.DEFAULT_RID
    export import Schema      = OntologyMod.Ontology.Schema

    export import ObjectType = ObjectTypeMod.ObjectType
    export import Object     = ObjectMod.Object
    export import Property   = PropertyMod.Property
    export import LinkType   = LinkTypeMod.LinkType
    export import ActionType = ActionTypeMod.ActionType
    export import Edit       = EditMod.Edit
    export import Validation = ValidationMod.Validation
    export import Naming     = NamingMod.Naming
    export import Holocron   = HolocronMod.Holocron
    export import HolocronEventListener = HolocronEventListenerMod.HolocronEventListener

    export import API          = ApiMod.API
}
export type Ontology = OntologyMod.Ontology
