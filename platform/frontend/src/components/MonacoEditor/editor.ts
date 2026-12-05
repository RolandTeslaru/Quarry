import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import JsonWorker from 'monaco-editor/language/json/json.worker?worker'
import { Editor, loader } from '@monaco-editor/react'

// Monaco from the bundle, not jsDelivr (the loader's default): no third-party fetch, works offline. Its
// languages run in workers; JSON has its own, everything else the editor's.
self.MonacoEnvironment = {
    getWorker: (_id, label) => (label === 'json' ? new JsonWorker() : new EditorWorker()),
}

loader.config({ monaco })

export default Editor
