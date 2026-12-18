const modelUrl = 'https://open.bigmodel.cn/api/paas/v4/chat/completions'

function contentFromSseLine(line: string) {
  const trimmed = line.trim()
  if (!trimmed.startsWith('data:')) return ''
  const data = trimmed.slice('data:'.length).trim()
  if (!data || data === '[DONE]') return ''

  try {
    const payload = JSON.parse(data) as {
      choices?: Array<{ delta?: { content?: string } }>
    }
    return payload.choices?.[0]?.delta?.content ?? ''
  } catch {
    return ''
  }
}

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

  const upstreamAbort = new AbortController()
  console.log("upstreamAbort: "+upstreamAbort);
  event.node.res.on('close', () => {
    if (!event.node.res.writableFinished) upstreamAbort.abort()
  })

  let upstream: Response
  try {
    upstream = await fetch(modelUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${glmApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'glm-5.3-flash',
        messages: [
          {
            role: 'user',
            content: `请改写下面这段文字，只输出改写后的正文。\n${text}`,
          },
        ],
        stream: true,
        max_tokens: 512,
      }),
      signal: upstreamAbort.signal,
    })
  } catch (error) {
    if (upstreamAbort.signal.aborted) return
    throw createError({
      statusCode: 502,
      statusMessage: 'Bad Gateway',
      message: '模型请求失败',
      cause: error,
    })
  }

  if (!upstream.ok || !upstream.body) {
    throw createError({
      statusCode: 502,
      statusMessage: 'Bad Gateway',
      message: '模型请求失败',
    })
  }

  const stream = createEventStream(event, { autoclose: false })
  const reader = upstream.body.getReader()
  const decoder = new TextDecoder()

  const forward = async () => {
    let pending = ''
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        pending += decoder.decode(value, { stream: true })
        console.log("pending: "+pending);
        const lines = pending.split('\n')
        console.log("lines: "+lines);
        pending = lines.pop() ?? ''
        console.log(".pop后的pending: "+pending);
        for (const line of lines) {
          const piece = contentFromSseLine(line)
          if (piece) await stream.push(piece)
        }
      }
    } catch (error) {
      if (!upstreamAbort.signal.aborted) throw error
    } finally {
      await stream.close()
    }
  }

  void forward()
  return stream.send()
})
