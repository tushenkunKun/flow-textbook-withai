<script setup lang="ts">
const { data: chapter } = await useFetch('/api/chapter')

function plain(html: string) {
  return html.replace(/<[^>]+>/g, '')
}
</script>

<template>
  <article v-if="chapter">
    <p v-for="block in chapter.blocks" :key="block.id">
      {{ block.type === 'paragraph' ? plain(block.text) : '' }}
    </p>
  </article>
</template>
