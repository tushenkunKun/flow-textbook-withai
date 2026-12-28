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
const saveFailed = ref(false)
const rewriteNotice = ref('')
const thinking = ref('')
const thinkingOpen = ref(true)
let rewriteAbort: AbortController | undefined

function blocksFromEditor(current: Editor) {
  const parsed = new DOMParser().parseFromString(current.getHTML(), 'text/html')
  const blocks = []
  for (const element of parsed.querySelectorAll('p')) {
    const id = element.getAttribute('data-block-id')
    if (!id) continue
    blocks.push({ id, type: 'paragraph' as const, text: element.outerHTML })
  }
  return blocks
}

async function saveChapter(current: Editor) {
  const currentChapter = chapter.value
  if (!currentChapter) return false
  const response = await fetch('/api/chapter', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: currentChapter.id,
      blocks: blocksFromEditor(current),
    }),
  })
  return response.ok
}

function textFromSseEvent(event: string) {
  let text = ''
  for (const line of event.split('\n')) {
    if (!line.startsWith('data:')) continue
    const value = line.slice('data:'.length)
    text += value.startsWith(' ') ? value.slice(1) : value
  }
  return text
}

function sseEventName(event: string) {
  for (const line of event.split('\n')) {
    if (!line.startsWith('event:')) continue
    const value = line.slice('event:'.length)
    return value.startsWith(' ') ? value.slice(1) : value
  }
  return ''
}

function applySseEvent(event: string) {
  const text = textFromSseEvent(event)
  if (!text) return
  if (sseEventName(event) === 'reasoning') thinking.value += text
  else {
    preview.value += text
    thinkingOpen.value = false
  }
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
  thinking.value = ''
  thinkingOpen.value = true
  rewriteNotice.value = ''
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
      rewriteNotice.value = '改写失败'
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
      for (const event of events) applySseEvent(event)
    }
    if (pending) applySseEvent(pending)
    if (!preview.value) rewriteNotice.value = '没有生成内容'
  } catch (error) {
    preview.value = ''
    if (!(error instanceof DOMException && error.name === 'AbortError')) {
      rewriteNotice.value = '改写失败'
    }
  } finally {
    rewriting.value = false
    thinkingOpen.value = false
    rewriteAbort = undefined
    if (!preview.value) {
      rewriteTarget.value = null
      currentEditor.setEditable(true)
    }
  }
}

async function confirmRewrite() {
  const target = rewriteTarget.value
  const currentEditor = editor.value
  if (!target || !currentEditor || rewriting.value || !preview.value) return
  currentEditor.view.dispatch(
    currentEditor.state.tr.insertText(preview.value, target.from, target.to),
  )
  preview.value = ''
  thinking.value = ''
  rewriteTarget.value = null
  rewriteNotice.value = ''
  currentEditor.setEditable(true)
  saveFailed.value = !(await saveChapter(currentEditor))
}

function cancelRewrite() {
  if (rewriting.value) {
    thinking.value = ''
    rewriteAbort?.abort()
    return
  }
  preview.value = ''
  thinking.value = ''
  rewriteTarget.value = null
  rewriteNotice.value = ''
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
      <dl v-if="selection" class="meta">
        <div>blockId：{{ selection.blockId }}</div>
        <div>选中：{{ selection.text }}</div>
        <div>范围：{{ selection.from }}-{{ selection.to }}</div>
      </dl>
      <div class="actions">
        <button class="primary" type="button" :disabled="rewriting || !selection || !!preview" @click="rewriteSelection">改写</button>
        <button v-if="!rewriting && preview" class="primary" type="button" @click="confirmRewrite">确认</button>
        <button v-if="rewriting || preview" type="button" @click="cancelRewrite">取消</button>
      </div>
      <details v-if="thinking" class="thinking" :open="thinkingOpen" @toggle="thinkingOpen = ($event.target as HTMLDetailsElement).open">
        <summary>思考</summary>
        <p>{{ thinking }}</p>
      </details>
      <p v-if="rewriting || preview" class="result">预览：{{ preview }}</p>
      <p v-if="rewriting && !preview && !thinking" class="notice">正在生成</p>
      <p v-if="rewriteNotice" class="notice">{{ rewriteNotice }}</p>
      <p v-if="saveFailed" class="notice">保存失败</p>
    </aside>
  </main>
</template>

<style scoped>
main {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 18rem;
  gap: 1.25rem;
  max-width: 72rem;
  margin: 0 auto;
  padding: 1.5rem;
}

aside {
  padding: 1rem;
  border: 1px solid #e4dfd6;
  border-radius: 8px;
  background: #fff;
}

.meta {
  margin: 0 0 0.9rem;
  color: #6b6560;
  font-size: 0.85rem;
  line-height: 1.6;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 0.9rem;
}

button {
  padding: 0.35rem 0.75rem;
  border: 1px solid #d8d2c8;
  border-radius: 6px;
  background: #fff;
  color: #2c2a26;
  font: inherit;
  cursor: pointer;
}

button.primary {
  border-color: #3d4a3a;
  background: #3d4a3a;
  color: #fff;
}

button:disabled {
  opacity: 0.45;
  cursor: default;
}

.thinking,
.result,
.notice {
  margin: 0.7rem 0 0;
  padding: 0.7rem 0.8rem;
  border-radius: 6px;
  white-space: pre-wrap;
  line-height: 1.65;
  font-size: 0.92rem;
}

.thinking {
  background: #f7f4ee;
  color: #5c564f;
}

.thinking p {
  margin: 0.5rem 0 0;
}

.thinking summary {
  cursor: pointer;
}

.result {
  background: #f3f6f2;
}

.notice {
  color: #6b6560;
}

:deep(.ProseMirror) {
  min-height: 28rem;
  padding: 1.25rem 1.4rem;
  border: 1px solid #e4dfd6;
  border-radius: 8px;
  color: #2c2a26;
  background: #fff;
  line-height: 1.8;
}

:deep(.ProseMirror p) {
  margin: 0 0 0.9rem;
}

:deep(.ProseMirror:focus) {
  outline: none;
}

@media (max-width: 800px) {
  main {
    grid-template-columns: 1fr;
  }
}
</style>
