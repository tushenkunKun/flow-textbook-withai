export default defineEventHandler(async (event) => {
  const body = await readBody<{ text?: unknown }>(event)
  const text = typeof body?.text === 'string' ? body.text : ''
  if (!text) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: '缺少要改写的文本',
    })
  }

  const { glmApiKey } = useRuntimeConfig(event)
  if (!glmApiKey) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Internal Server Error',
      message: '未配置模型密钥',
    })
  }

  return { received: text.length }
})
