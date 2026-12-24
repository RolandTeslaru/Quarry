import { Highlight } from '@tiptap/extension-highlight'
import { TextAlign } from '@tiptap/extension-text-align'
import { TextStyleKit } from '@tiptap/extension-text-style'
import { StarterKit } from '@tiptap/starter-kit'
import { cn } from '@quarry/standard-ui/utils/cn'
import { Caption } from './figures/Caption'
import { ConstellationFigure } from './figures/ConstellationFigure'
import { MediaFigure } from './figures/MediaFigure'
import { MediaMention } from './mentions/MediaMention'
import { ObjectMention } from './mentions/ObjectMention'
import { ResourceMention } from './mentions/ResourceMention'

// What a dossier can hold and how its text looks, the same on screen and on paper.
export const extensions = [
    StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link:    false,
    }),
    TextStyleKit.configure({ backgroundColor: false }),
    TextAlign.configure({ types: ['paragraph', 'heading'] }),
    Highlight,
    ObjectMention,
    ResourceMention,
    MediaMention,
    MediaFigure,
    ConstellationFigure,
    Caption,
]

export const textStyles = [
    'text-base leading-normal text-foreground outline-none',
    '[&_p+p]:mt-3 [&_h1]:text-[32px] [&_h2]:text-2xl [&_h3]:text-xl',
    '[&_:is(h1,h2,h3)]:font-semibold [&_:is(h1,h2,h3)]:tracking-tight',
    '[&_:is(h1,h2,h3)]:leading-tight [&_:is(h1,h2,h3)]:mb-3',
    '[&_:is(h1,h2,h3):not(:first-child)]:mt-6',
    '[&_ul]:list-disc [&_ol]:list-decimal [&_:is(ul,ol)]:pl-7 [&_:is(ul,ol)]:my-2',
    '[&_blockquote]:my-4 [&_blockquote]:border-l-4 [&_blockquote]:border-primary/40',
    '[&_blockquote]:pl-4 [&_blockquote]:italic',
    '[&_mark]:bg-yellow-200 [&_mark]:text-yellow-950',
    '[&_code]:font-mono [&_code]:text-sm [&_code]:bg-muted [&_code]:rounded [&_code]:px-1',
    '[&_pre]:my-3 [&_pre]:rounded [&_pre]:bg-muted [&_pre]:p-3 [&_pre_code]:p-0',
    '[&_hr]:my-5 [&_hr]:border-border',
].join(' ')

export const pageStyles = cn(
    'surface-panel mx-auto w-full max-w-[820px] min-h-[1060px] cursor-text border shadow-sm',
    'px-[clamp(2rem,8%,6rem)] py-16',
    textStyles,
)
