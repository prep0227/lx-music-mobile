import settingState from '@/store/setting/state'

const getEndpoint = () => {
  const base = settingState.setting['ai.apiBaseUrl'].trim().replace(/\/+$/, '')
  if (!base) throw new Error(global.i18n.t('ai__error_no_base_url'))
  return base.endsWith('/chat/completions') ? base : `${base}/chat/completions`
}

interface AiResponse {
  error?: { message?: string }
  message?: string
  choices?: Array<{ message?: { content?: string } }>
  usage?: LX.Ai.ChatResult['usage']
}

const getErrorMessage = (data: AiResponse | null, text: string) => {
  if (data && typeof data.error?.message == 'string') return data.error.message
  if (data && typeof data.message == 'string') return data.message
  return text.slice(0, 200) || global.i18n.t('ai__error_unknown')
}

export const chatCompletion = async(
  messages: LX.Ai.ChatMessage[],
  options: LX.Ai.ChatOptions = {},
): Promise<LX.Ai.ChatResult> => {
  const apiKey = settingState.setting['ai.apiKey'].trim()
  if (!apiKey) throw new Error(global.i18n.t('ai__error_no_key'))
  const model = settingState.setting['ai.model'].trim()
  if (!model) throw new Error(global.i18n.t('ai__error_no_model'))

  const controller = new AbortController()
  const timeout = setTimeout(() => { controller.abort() }, 60000)
  const body: Record<string, any> = {
    model,
    messages,
    temperature: options.temperature ?? 0.4,
    max_tokens: options.maxTokens ?? 1200,
  }
  if (options.json) body.response_format = { type: 'json_object' }
  if (!settingState.setting['ai.enableThinking']) body.thinking = { type: 'disabled' }

  try {
    const response = await fetch(getEndpoint(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    const text: string = await response.text()
    let data: AiResponse | null = null
    try {
      data = JSON.parse(text) as AiResponse
    } catch {
      data = null
    }
    if (!response.ok) throw new Error(getErrorMessage(data, text))
    const content = data?.choices?.[0]?.message?.content
    if (typeof content != 'string' || !content.trim()) throw new Error(global.i18n.t('ai__error_empty'))
    return { content, usage: data?.usage }
  } catch (err) {
    if (err instanceof Error && err.name == 'AbortError') throw new Error(global.i18n.t('ai__error_timeout'))
    throw err
  } finally {
    clearTimeout(timeout)
  }
}

export const testAiConnection = async(): Promise<LX.Ai.TestResult> => {
  const start = Date.now()
  try {
    await chatCompletion([
      { role: 'user', content: '只回复 OK' },
    ], { temperature: 0, maxTokens: 8 })
    return { ok: true, elapsed: Date.now() - start }
  } catch (err: any) {
    return { ok: false, message: err?.message ?? String(err), elapsed: Date.now() - start }
  }
}
