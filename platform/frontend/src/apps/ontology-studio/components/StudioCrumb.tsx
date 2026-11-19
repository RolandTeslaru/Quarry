import { Link } from '@tanstack/react-router'
import { Breadcrumb } from '@quarry/standard-ui/foundations/breadcrumb'

/** A type page's first crumb: back to the studio's home. */
export function StudioCrumb() {
    return (
        <Breadcrumb.Link asChild>
            <Link to='/ontology-studio'>Ontology Studio</Link>
        </Breadcrumb.Link>
    )
}
