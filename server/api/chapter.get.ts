import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const chapterPath = join(process.cwd(), 'server/data/chapter.json')

export default defineEventHandler(async () => {
  const raw = await readFile(chapterPath, 'utf8')
  return JSON.parse(raw)
})
