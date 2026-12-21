import React from 'react'
import { DialogSDK } from '../sdk'
import { Dialog } from '../../../foundations/dialog'
import { cn } from '../../../utils/cn'
import { DialogIcon } from './DialogIcon'
import { useAnimationDelay, SPLIT_SHELL } from './motion'

const SplitHeader: DialogSDK.SplitTemplate.Header = ({ children }) => (
    <div className='grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2'>{children}</div>
)

const SplitIcon: DialogSDK.SplitTemplate.Icon = ({ icon, size = 'default' }) => (
    <DialogIcon
        icon={icon}
        size={size === 'lg' ? 40 : 24}
        className={cn('shrink-0', size === 'lg' ? 'size-10' : 'size-6')}
    />
)

const SplitTitle: DialogSDK.SplitTemplate.Title = ({ children }) => (
    <h2 className='type-section-title'>{children}</h2>
)

const SplitDescription: DialogSDK.SplitTemplate.Description = ({ children }) => (
    <p className='col-span-2 type-secondary'>{children}</p>
)

export const Template: DialogSDK.Template = ({
    children,
    entry,
    dialogsSize,
    index,
    blockTransparency,
    className,
    dismissible = true,
}) => {
    const delayStyle = useAnimationDelay(entry.isOpen)
    const scaleOffset = (index - (dialogsSize - 1)) * 8
    const verticalOffset = (index - (dialogsSize - 1)) * 40
    const finalScale = 1 + scaleOffset / 100

    const blockDismiss = dismissible ? undefined : (e: Event) => e.preventDefault()

    return (
        <Dialog.Root
            open={entry.isOpen}
            onOpenChange={(open) => {
                if (!open && dismissible) {
                    DialogSDK.actions.pop(entry.dialogId)
                }
            }}
        >
            <Dialog.Content
                style={{
                    ...delayStyle,
                    transform: `translate(-50%, -50%) translateY(${verticalOffset}px) scale(${finalScale})`,

                    filter: `brightness(${1 / (dialogsSize - index)})`,
                }}
                darkenBackground={index === 0}
                blockTransparency={blockTransparency}
                className={className}
                onInteractOutside={blockDismiss}
                onEscapeKeyDown={blockDismiss}
            >
                {children}
            </Dialog.Content>
        </Dialog.Root>
    )
}

export const UnstyledTemplate: DialogSDK.UnstyledTemplate = ({
    children,
    entry,
    dialogsSize,
    index,
    className,
    dismissible = true,
}) => {
    const delayStyle = useAnimationDelay(entry.isOpen)
    const scaleOffset = (index - (dialogsSize - 1)) * 8
    const verticalOffset = (index - (dialogsSize - 1)) * 40
    const finalScale = 1 + scaleOffset / 100

    const blockDismiss = dismissible ? undefined : (e: Event) => e.preventDefault()

    return (
        <Dialog.Root
            open={entry.isOpen}
            onOpenChange={(open) => {
                if (!open && dismissible) {
                    DialogSDK.actions.pop(entry.dialogId)
                }
            }}
        >
            <Dialog.Content
                unstyled
                style={{
                    ...delayStyle,
                    transform: `translate(-50%, -50%) translateY(${verticalOffset}px) scale(${finalScale})`,
                }}
                darkenBackground={index === 0}
                className={className}
                onInteractOutside={blockDismiss}
                onEscapeKeyDown={blockDismiss}
            >
                {children}
            </Dialog.Content>
        </Dialog.Root>
    )
}

export const SplitTemplate: DialogSDK.SplitTemplate = Object.assign(
    ({
        children,
        sidebarClassName,
        contentClassName,
        sidebarRenderer,
        surfaceStyle,
        entry,
        dialogsSize,
        index,
        className,
        dismissible = true,
    }: DialogSDK.SplitTemplate.Props) => {
        const delayStyle = useAnimationDelay(entry.isOpen)
        const scaleOffset = (index - (dialogsSize - 1)) * 8
        const verticalOffset = (index - (dialogsSize - 1)) * 40
        const finalScale = 1 + scaleOffset / 100

        const blockDismiss = dismissible ? undefined : (e: Event) => e.preventDefault()

        return (
            <Dialog.Root
                open={entry.isOpen}
                onOpenChange={(open) => {
                    if (!open && dismissible) {
                        DialogSDK.actions.pop(entry.dialogId)
                    }
                }}
            >
                <Dialog.Content
                    unstyled
                    layout='split'
                    style={{
                        ...delayStyle,
                        transform: `translate(-50%, -50%) translateY(${verticalOffset}px) scale(${finalScale})`,
                    }}
                    darkenBackground={index === 0}
                    className={cn(SPLIT_SHELL, className)}
                    onInteractOutside={blockDismiss}
                    onEscapeKeyDown={blockDismiss}
                >
                    <div
                        className={cn(
                            'surface-elevated-sidebar rounded-l-xl border border-r-separator min-w-[200px] pb-4 px-6 pt-5 flex flex-col gap-2 ',
                            sidebarClassName,
                        )}
                        style={{ ...surfaceStyle, ...delayStyle }}
                    >
                        {sidebarRenderer()}
                    </div>
                    <div
                        className={cn(
                            // Unpadded: Dialog.Header, Body and Footer pad themselves in the split layout.
                            'relative surface-elevated rounded-r-xl border-y border-r flex flex-col h-full flex-1 min-h-[150px]',
                            contentClassName,
                        )}
                        style={{ ...surfaceStyle, ...delayStyle }}
                    >
                        {children}
                    </div>
                </Dialog.Content>
            </Dialog.Root>
        )
    },
    {
        Header: SplitHeader,
        Icon: SplitIcon,
        Title: SplitTitle,
        Description: SplitDescription,
    },
)

export const TripleSplitTemplate: DialogSDK.TripleSplitTemplate = ({
    children,
    leftSidebarClassName,
    rightSidebarClassName,
    contentClassName,
    leftSidebarRenderer,
    rightSidebarRenderer,
    surfaceStyle,
    entry,
    dialogsSize,
    index,
    className,
    dismissible = true,
}) => {
    const rightSidebar = rightSidebarRenderer()
    const delayStyle = useAnimationDelay(entry.isOpen)
    const scaleOffset = (index - (dialogsSize - 1)) * 8
    const verticalOffset = (index - (dialogsSize - 1)) * 40
    const finalScale = 1 + scaleOffset / 100

    const blockDismiss = dismissible ? undefined : (e: Event) => e.preventDefault()

    return (
        <Dialog.Root
            open={entry.isOpen}
            onOpenChange={(open) => {
                if (!open && dismissible) {
                    DialogSDK.actions.pop(entry.dialogId)
                }
            }}
        >
            <Dialog.Content
                unstyled
                style={{
                    ...delayStyle,
                    transform: `translate(-50%, -50%) translateY(${verticalOffset}px) scale(${finalScale})`,
                }}
                darkenBackground={index === 0}
                className={cn(SPLIT_SHELL, className)}
                onInteractOutside={blockDismiss}
                onEscapeKeyDown={blockDismiss}
            >
                <div
                    className={cn(
                        'surface-elevated-sidebar rounded-l-xl border border-r-separator min-w-[200px] p-4 pt-5 flex flex-col gap-2 ',
                        leftSidebarClassName,
                    )}
                    style={{ ...surfaceStyle, ...delayStyle }}
                >
                    {leftSidebarRenderer()}
                </div>
                <div
                    className={cn(
                        'surface-elevated border-y flex flex-col h-full gap-4 p-3 flex-1  min-h-[150px] ',
                        !rightSidebar && 'rounded-r-xl border-r',
                        contentClassName,
                    )}
                    style={{ ...surfaceStyle, ...delayStyle }}
                >
                    {children}
                </div>
                {rightSidebar && (
                    <div
                        className={cn(
                            'surface-elevated-sidebar rounded-r-xl border border-l-separator min-w-[200px] p-4 pt-5 flex flex-col gap-2 ',
                            rightSidebarClassName,
                        )}
                        style={{ ...surfaceStyle, ...delayStyle }}
                    >
                        {rightSidebar}
                    </div>
                )}
            </Dialog.Content>
        </Dialog.Root>
    )
}
