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

<style scoped>
article {
  max-width: 42rem;
  margin: 0 auto;
  padding: 2rem 1.5rem 3rem;
  line-height: 1.85;
}

p {
  margin: 0 0 1rem;
}
</style>
