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
  editor.value?.destroy()
})
</script>

<template>
  <main>
    <ClientOnly>
      <EditorContent v-if="editor" :editor="editor" />
    </ClientOnly>
    <dl v-if="selection">
      <div>blockId：{{ selection.blockId }}</div>
      <div>选中：{{ selection.text }}</div>
      <div>范围：{{ selection.from }}-{{ selection.to }}</div>
    </dl>
  </main>
</template>

<style scoped>
:deep(.ProseMirror) {
  min-height: 12rem;
  padding: 0.75rem;
  border: 1px solid #ccc;
}

:deep(.ProseMirror:focus) {
  outline: none;
}
</style>
