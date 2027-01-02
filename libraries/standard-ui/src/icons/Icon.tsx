import { lazy, Suspense, type ComponentType, type SVGProps } from 'react'
import { Spinner } from '../foundations/spinner'
import { cn } from '../utils/cn'
import { useIconPaths } from './useIconPaths'
import { brandIconLoaders, isBrandIconName, type BrandIconName } from './brands'
import type { IconDrawing, IconProps, PathIconName } from './types'

export function Icon(props: IconProps) {
    if (props.name === 'spinner')
        return <SpinnerIcon {...props} />

    if (isBrandIconName(props.name))
        return <BrandIcon {...props} name={props.name} />

    return <PathIcon {...props} name={props.name} />
}

function SpinnerIcon({ name: _, filled: _filled, classic: _classic, size = 16, title, className, ...props }: IconProps) {
    return (
        <Spinner
            width={size}
            height={size}
            role='status'
            aria-label={title}
            className={cn('shrink-0', className)}
            elementClassName='fill-current'
            {...props}
        />
    )
}

// One lazy component per logo, made on first use: a new one each render would remount it.
const brandIcons = new Map<BrandIconName, ComponentType<SVGProps<SVGSVGElement>>>()

function BrandIcon({ name, filled: _filled, classic: _classic, size = 16, title, className, ...props }: IconProps & { name: BrandIconName }) {
    let Logo = brandIcons.get(name)

    if (!Logo) {
        Logo = lazy(brandIconLoaders[name])
        brandIcons.set(name, Logo)
    }

    const hasLabel = Boolean(title || props['aria-label'] || props['aria-labelledby'])

    return (
        // Its square kept while it loads, so nothing beside it moves.
        <Suspense fallback={<span className={cn('inline-block shrink-0', className)} style={{ width: size, height: size }} />}>
            <Logo
                width={size}
                height={size}
                aria-hidden={hasLabel ? undefined : true}
                role={hasLabel ? 'img' : undefined}
                aria-label={title}
                data-icon={name}
                className={cn('shrink-0', className)}
                {...props}
            />
        </Suspense>
    )
}

function PathIcon({ name, size = 16, title, filled = false, classic = false, className, ...props }: IconProps & { name: PathIconName }) {
    let drawing: IconDrawing = 'outline'
    let grid = 16

    if (filled)
        drawing = 'filled'

    if (classic) {
        drawing = 'classic'
        grid = 20
    }

    const { paths, failed } = useIconPaths(name, drawing)
    const hasLabel = Boolean(title || props['aria-label'] || props['aria-labelledby'])

    // Only the older drawings cut their holes this way.
    const fillRule = classic ? 'evenodd' : undefined

    let loadState = 'loading'

    if (failed) {
        loadState = 'error'
    } else if (paths) {
        loadState = 'loaded'
    }

    return (
        <svg
            xmlns='http://www.w3.org/2000/svg'
            width={size}
            height={size}
            viewBox={`0 0 ${grid} ${grid}`}
            fill='currentColor'
            aria-hidden={hasLabel ? undefined : true}
            role={hasLabel ? 'img' : undefined}
            data-icon={name}
            data-load-state={loadState}
            className={cn('shrink-0', className)}
            {...props}
        >
            {title && <title>{title}</title>}
            {paths?.map((path, index) => <path key={index} d={path} fillRule={fillRule} />)}
        </svg>
    )
}

export { Icon as LazyIcon }
