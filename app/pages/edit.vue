<script setup lang="ts">
import { Editor, EditorContent } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import Paragraph from '@tiptap/extension-paragraph'
import type { Doc } from '#shared/types/doc'

const { data: chapter } = await useFetch<Doc>('/api/chapter')
  console.log({ data: chapter });
  

const html = computed(() => {
  const blocks = chapter.value?.blocks ?? []
  return blocks
    .filter(block => block.type === 'paragraph')
    .map(block => block.text)
    .join('')
})

type Selection = {
  blockId: string
  text: string
  from: number
  to: number
}

const selection = ref<Selection | null>(null)
const editor = shallowRef<Editor>()
const preview = ref('')
const rewriting = ref(false)
const rewriteTarget = ref<Selection | null>(null)
let rewriteAbort: AbortController | undefined

function textFromSseEvent(event: string) {
  let text = ''
  for (const line of event.split('\n')) {
    if (!line.startsWith('data:')) continue
    const value = line.slice('data:'.length)
    text += value.startsWith(' ') ? value.slice(1) : value
  }
  return text
}

const ParagraphWithId = Paragraph.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      blockId: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-block-id'),
        renderHTML: (attributes: { blockId?: string | null }) => {
          if (!attributes.blockId) return {}
          return { 'data-block-id': attributes.blockId }
        },
      },
    }
  },
})

function readSelection(current: Editor) {
  const { from, to, empty } = current.state.selection
  if (empty) {
    selection.value = null
    return
  }

  const fromId = current.state.doc.resolve(from).parent.attrs.blockId as string | null
  const toId = current.state.doc.resolve(to).parent.attrs.blockId as string | null
  const text = current.state.doc.textBetween(from, to, '')
  if (!fromId || fromId !== toId || !text) {
    selection.value = null
    return
  }

  selection.value = { blockId: fromId, text, from, to }
}

async function rewriteSelection() {
  const current = selection.value
  const currentEditor = editor.value
  if (!current || !currentEditor || rewriting.value) return

  const target = { ...current }
  rewriteTarget.value = target
  preview.value = ''
  rewriting.value = true
  currentEditor.setEditable(false)
  rewriteAbort = new AbortController()

  try {
    const response = await fetch('/api/rewrite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: target.text }),
      signal: rewriteAbort.signal,
    })
    if (!response.ok || !response.body) {
      preview.value = ''
      return
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let pending = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      pending += decoder.decode(value, { stream: true })
      const events = pending.split('\n\n')
      pending = events.pop() ?? ''
      for (const event of events) preview.value += textFromSseEvent(event)
    }
    if (pending) preview.value += textFromSseEvent(pending)
  } catch {
    preview.value = ''
  } finally {
    rewriting.value = false
    rewriteAbort = undefined
    if (!preview.value) {
      rewriteTarget.value = null
      currentEditor.setEditable(true)
    }
  }
}

function confirmRewrite() {
  const target = rewriteTarget.value
  const currentEditor = editor.value
  if (!target || !currentEditor || rewriting.value || !preview.value) return
  currentEditor.view.dispatch(
    currentEditor.state.tr.insertText(preview.value, target.from, target.to),
  )
  preview.value = ''
  rewriteTarget.value = null
  currentEditor.setEditable(true)
}

function cancelRewrite() {
  if (rewriting.value) {
    rewriteAbort?.abort()
    return
  }
  preview.value = ''
  rewriteTarget.value = null
  editor.value?.setEditable(true)
}

onMounted(() => {
  editor.value = new Editor({
    content: html.value,
    extensions: [
      StarterKit.configure({ paragraph: false }),
      ParagraphWithId,
    ],
    onSelectionUpdate: ({ editor: current }) => readSelection(current),
  })
})

onBeforeUnmount(() => {
  rewriteAbort?.abort()
  editor.value?.destroy()
})
</script>

<template>
  <main>
    <ClientOnly>
      <EditorContent v-if="editor" :editor="editor" />
    </ClientOnly>
    <aside>
      <dl v-if="selection">
        <div>blockId：{{ selection.blockId }}</div>
        <div>选中：{{ selection.text }}</div>
        <div>范围：{{ selection.from }}-{{ selection.to }}</div>
      </dl>
      <button type="button" :disabled="rewriting || !selection || !!preview" @click="rewriteSelection">改写</button>
      <button v-if="!rewriting && preview" type="button" @click="confirmRewrite">确认</button>
      <button v-if="rewriting || preview" type="button" @click="cancelRewrite">取消</button>
      <p v-if="rewriting || preview">预览：{{ preview }}</p>
    </aside>
  </main>
</template>

<style scoped>
main {
  display: flex;
  gap: 1rem;
  align-items: flex-start;
  color: #222;
  background: #fff;
}

aside {
  width: 18rem;
}

aside p {
  white-space: pre-wrap;
}

:deep(.ProseMirror) {
  min-height: 12rem;
  padding: 0.75rem;
  border: 1px solid #ccc;
  color: #222;
  background: #fff;
}

:deep(.ProseMirror:focus) {
  outline: none;
}
</style>
