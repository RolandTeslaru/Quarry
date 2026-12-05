// How far apart the layout puts tables, per axis: a multiple of the layout's gaps. Kept per browser;
// storage can be unavailable (private window, blocked site data): reads fall back to the default,
// and a choice lasts until reload.

export type SpacingAxis = 'horizontal' | 'vertical'

export type Spacing = Record<SpacingAxis, number>

/** The spacings each axis offers, tightest first. */
export const SPACING_STEPS = [0.5, 0.75, 1, 1.5, 2, 3]

const DEFAULT_STEP = 1

const STORAGE_PREFIX = 'quarry.architecture.schema-map.spacing'



export function readSpacing(): Spacing {
    return {
        horizontal: readStep('horizontal'),
        vertical:   readStep('vertical'),
    }
}



export function writeSpacing(axis: SpacingAxis, step: number): void {
    try {
        localStorage.setItem(`${STORAGE_PREFIX}.${axis}`, String(step))
    } catch {
        // Storage unavailable: the choice lasts until reload.
    }
}



function readStep(axis: SpacingAxis): number {
    try {
        const step = Number(localStorage.getItem(`${STORAGE_PREFIX}.${axis}`))

        if (SPACING_STEPS.includes(step))
            return step
    } catch {
        // Fall through to the default.
    }

    return DEFAULT_STEP
}
