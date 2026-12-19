import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const chapterPath = join(process.cwd(), 'server/data/chapter.json')

export default defineEventHandler(async (event) => {
  const body = await readBody<{ id?: unknown; blocks?: unknown }>(event)
  if (!body || typeof body.id !== 'string' || !Array.isArray(body.blocks)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: '文档格式不对',
    })
  }

  await writeFile(chapterPath, `${JSON.stringify(body, null, 2)}\n`, 'utf8')
  return body
})
