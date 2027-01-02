import { useLayoutEffect, useRef, useState } from 'react'
import type { Ontology } from '@quarry/shared/domain'
import { Button } from '@quarry/standard-ui/foundations/button'
import { Popover } from '@quarry/standard-ui/foundations/popover'
import { CopyButton } from '@/components/Copyable'

const WEB_ADDRESS = /^https?:\/\/\S+$/

interface Props {
    value: Ontology.Property.Value
}



// A value as people read it.
export function PropertyValue({ value }: Props) {

    if (value === null)
        return <span className='type-secondary'>—</span>

    if (value === true)
        return 'Yes'

    if (value === false)
        return 'No'

    const text = String(value)

    if (WEB_ADDRESS.test(text))
        return (
            <a
                href={text} title={text} target='_blank' rel='noreferrer'
                className='block truncate text-primary hover:underline'
            >
                {text}
            </a>
        )

    return <Text key={text} text={text} />
}



// One line. When that cuts it off, clicking it shows the rest.
function Text({ text }: { text: string }) {

    const line = useRef<HTMLSpanElement>(null)

    const [isCut, setIsCut] = useState(false)

    useLayoutEffect(() => {
        const { scrollWidth, clientWidth } = line.current!

        setIsCut(scrollWidth > clientWidth)
    }, [])

    if (!isCut)
        return <span ref={line} className='block truncate'>{text}</span>

    return (
        // Modal, or the drawer or dialog it's in would keep it from scrolling.
        <Popover.Root modal>
            <Popover.Trigger asChild>
                <Button
                    variant='minimal' shouldBounce={false}
                    className='-mx-1.5 -my-0.5 flex h-auto w-[calc(100%+0.75rem)] justify-start px-1.5 py-0.5 font-normal'
                >
                    <span className='truncate'>{text}</span>
                </Button>
            </Popover.Trigger>

            <Popover.Content side='left' className='w-96 p-0'>
                <p
                    className='type-body max-h-80 overflow-y-auto overscroll-contain
                        py-3 pr-11 pl-3 whitespace-pre-wrap wrap-anywhere'
                >
                    {text}
                </p>

                <div className='absolute top-2.5 right-3'>
                    <CopyButton value={text} what='Value' />
                </div>
            </Popover.Content>
        </Popover.Root>
    )
}
