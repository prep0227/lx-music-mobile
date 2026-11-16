/**
 * AI 推荐链路的纯函数部分，不依赖 React Native，便于单独测试。
 */

export interface ScoreInput {
  name: string
  singer: string
  album?: string
  interval?: string | null
  rank: number
  limit: number
  seedHit?: boolean
  affinity: number
  queries: string[]
}

export const SEED_BONUS = 0.5
export const REJECT_PATTERN = /伴奏|铃声|试听版|片段|karaoke|instrumental|串烧|连版|合集/i
export const NOISE_PATTERN = /慢摇|夜店|车载|舞曲|dj|remix|翻自|cover|抖音热|网络流行|精选/i
export const MIN_SECONDS = 60
export const MAX_SECONDS = 900

export const normalizeText = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()

export const nameKey = (name: string) => {
  return name
    .replace(/（[^）]*）|\([^)]*\)|【[^】]*】|\[[^\]]*\]|\{[^}]*\}/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase()
}

export const parseInterval = (interval: string | null | undefined) => {
  if (!interval) return 0
  const parts = interval.split(':')
  let seconds = 0
  let unit = 1
  while (parts.length) {
    seconds += Number(parts.pop()) * unit
    unit *= 60
  }
  return Number.isFinite(seconds) ? seconds : 0
}

export const isDurationUsable = (seconds: number) => {
  if (!seconds) return true
  return seconds >= MIN_SECONDS && seconds <= MAX_SECONDS
}

export const scoreCandidate = (input: ScoreInput) => {
  const text = `${input.name} ${input.singer} ${input.album ?? ''}`.toLowerCase()
  let hit = 0
  for (const query of input.queries) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) continue
    const matched = words.filter(word => text.includes(word)).length
    if (matched) hit += matched / words.length
  }
  const coverage = Math.min(hit / Math.max(input.queries.length, 1), 1)
  const rankScore = Math.max(0, 1 - input.rank / Math.max(input.limit, 1))
  const seconds = parseInterval(input.interval)
  const durationFit = seconds >= 150 && seconds <= 420 ? 1 : 0
  const noise = NOISE_PATTERN.test(text) ? 1 : 0
  const base = 0.35 * rankScore + 0.3 * coverage + 0.2 * input.affinity + 0.1 * durationFit - 0.25 * noise
  return input.seedHit ? base + SEED_BONUS : base
}
