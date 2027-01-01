import { useLayoutEffect, useRef, useState } from 'react'
import { produce } from 'immer'
import { createWithEqualityFn } from 'zustand/traditional'
import { shallow } from 'zustand/shallow'
import { Ontology } from '@quarry/shared/domain'
import type { BaseSDK } from '@/SDKs/core/BaseSDK'
import { ObjectFiltersLocalSDK } from '.'
import { selectors } from './selectors'
import type { State } from './state'

import Filter = Ontology.Query.Filter

interface Options {
    filters:  Filter[]
    onChange: (filters: Filter[]) => void

    text?:          string
    lockedFilters?: Filter[]
}

const NONE: Filter[] = []



// The SDK of filters that aren't kept in a store: in a URL, or in a part of something else.
export function useObjectFiltersSDK({ filters, onChange, text = '', lockedFilters = NONE }: Options): ObjectFiltersLocalSDK {

    const latestOnChange = useRef(onChange)

    const [{ sdk, copy }] = useState(() => createSDK(
        {
            text,
            filters,
            lockedFilters,
            readOnly: false,
            selectors,
        },
        next => latestOnChange.current(next),
    ))

    useLayoutEffect(() => {
        latestOnChange.current = onChange

        copy.setState({
            text,
            filters,
            lockedFilters,
        })
    }, [copy, text, filters, lockedFilters, onChange])

    return sdk
}



// The copy is only for reading. Changes go to the owner, and come back as its next list.
function createSDK(initial: State, onChange: (filters: Filter[]) => void) {

    const copy = createWithEqualityFn<State>(() => initial, shallow)

    const store = Object.assign((selector: (state: State) => unknown) => copy(selector), {
        ...copy,
        setState: (recipe: (state: State) => void) => {
            const { filters } = produce(copy.getState(), recipe)

            onChange(filters)
        },
    })

    const sdk = new ObjectFiltersLocalSDK(store as unknown as BaseSDK.Store<State>)

    return {
        sdk,
        copy,
    }
}
