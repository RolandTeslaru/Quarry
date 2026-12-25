import { Button } from '@quarry/standard-ui/foundations/button'
import { ButtonGroup } from '@quarry/standard-ui/foundations/button-group'
import { DropdownMenu } from '@quarry/standard-ui/foundations/dropdownMenu'
import type { ViewOptionsState, ViewSize } from '@/hooks/useViewOptions'

// The current choice filled with primary: Button's own `active` ring is too faint to read.
const OPTION = `data-[active=true]:border-primary data-[active=true]:bg-primary data-[active=true]:text-primary-foreground
    data-[active=true]:hover:bg-primary-hover data-[active=true]:ring-0`



export function ViewOptions({ showAs, setShowAs, viewSize, setViewSize }: ViewOptionsState) {
    return (
        <div className='flex items-center gap-2'>
            <ButtonGroup aria-label='Show items as'>
                <Button
                    variant='outlined'
                    size='sm'
                    className={OPTION}
                    icon='grid-view'
                    aria-label='Icons'
                    active={showAs === 'icons'}
                    onClick={() => setShowAs('icons')}
                />
                <Button
                    variant='outlined'
                    size='sm'
                    className={OPTION}
                    icon='list'
                    aria-label='List'
                    active={showAs === 'list'}
                    onClick={() => setShowAs('list')}
                />
            </ButtonGroup>

            <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                    <Button
                        variant='outlined'
                        size='sm'
                        icon='zoom-in'
                        endIcon='caret-down'
                        aria-label='Item size'
                    />
                </DropdownMenu.Trigger>
                <DropdownMenu.Content align='end'>
                    <DropdownMenu.Label>Item size</DropdownMenu.Label>
                    <DropdownMenu.RadioGroup value={viewSize} onValueChange={value => setViewSize(value as ViewSize)}>
                        <DropdownMenu.RadioItem value='default'>Default</DropdownMenu.RadioItem>
                        <DropdownMenu.RadioItem value='sm'>Small</DropdownMenu.RadioItem>
                    </DropdownMenu.RadioGroup>
                </DropdownMenu.Content>
            </DropdownMenu.Root>
        </div>
    )
}
