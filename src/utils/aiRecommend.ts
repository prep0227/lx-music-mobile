import musicSdk from '@/utils/musicSdk'
import { toNewMusicInfo } from '@/utils'
import { chatCompletion } from '@/utils/aiChat'
import {
  isDurationUsable,
  nameKey,
  normalizeText,
  parseInterval,
  REJECT_PATTERN,
  scoreCandidate,
} from '@/utils/aiScore'
import { getListenStats } from '@/utils/listenHistory'

const SOURCES = ['kw', 'kg', 'tx', 'wy', 'mg'] as const
const SEED_SOURCES = ['kw', 'tx', 'wy'] as const
const PER_SOURCE_LIMIT = 6
const MAX_CANDIDATES = 400
const MAX_PER_SINGER = 2
const MAX_OUTPUT = 80
const CONCURRENCY = 8
const CACHE_TTL = 5 * 60 * 1000
const CACHE_MAX = 300
const PICK_POOL = 30
const DEFAULT_LIMIT = 15
const MIN_LIMIT = 5
const MAX_LIMIT = 20

const INTENT_SYSTEM = [
  '你是音乐检索助手。把用户的听歌需求转成检索计划，只输出 json。',
  '格式：{"title":"不超过 10 字的主题","seeds":[{"name":"歌名","singer":"歌手"}],"queries":["2-4 组检索词"],"exclude":["排除词"],"summary":"一句话思路，不超过 40 字"}',
  'seeds 给出 8-12 首你认为最符合该需求的真实歌曲，必须真实存在、不要编造；这是最关键的部分，用来在曲库里精确定位同类作品。',
  'queries 给 2-4 组风格、乐器或年代关键词，用于补充召回；不要写「好听的歌」这类空话。',
].join('\n')

const PICK_SYSTEM = [
  '你是音乐推荐师。从给定候选里挑歌并写推荐理由，只输出 json。',
  '格式：{"title":"歌单标题，不超过 12 字","summary":"整体说明，不超过 60 字","picks":[{"i":1,"reason":"不超过 30 字"}]}',
  'i 是候选序号，只能取给定列表里出现过的数字，禁止编造歌曲。',
  '同一歌手的歌最多 2 首；不要选串烧、合集、伴奏、DJ 版、铃声。',
  '只挑真正符合需求的。候选不够或大多不合适时，宁可少给几首，也不要凑数。',
  'reason 要具体，说节奏、编曲、人声或情绪，不要写「很好听」「值得一听」。',
].join('\n')

const searchCache = new Map<string, { at: number, list: LX.Music.MusicInfoOnline[] }>()

const mapLimit = async<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> => {
  const results: R[] = []
  let cursor = 0
  const workerCount = Math.min(limit, items.length)
  const workers: Array<Promise<void>> = []
  for (let i = 0; i < workerCount; i++) {
    workers.push((async() => {
      while (cursor < items.length) {
        const index = cursor
        cursor += 1
        results[index] = await fn(items[index])
      }
    })())
  }
  await Promise.all(workers)
  return results
}

const searchOne = async(source: typeof SOURCES[number], query: string, limit: number): Promise<LX.Music.MusicInfoOnline[]> => {
  const key = `${source}::${limit}::${query}`
  const cached = searchCache.get(key)
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.list
  const module = musicSdk[source] as { musicSearch?: { search: (query: string, page: number, limit: number) => Promise<{ list: LX.Music.MusicInfoOnline[] }> } }
  if (!module.musicSearch) return []
  const result = await module.musicSearch.search(query, 1, limit)
  const list = (result.list ?? [])
    .slice(0, limit)
    .map(item => toNewMusicInfo(item) as LX.Music.MusicInfoOnline)
  if (searchCache.size >= CACHE_MAX) {
    const oldest = searchCache.keys().next().value
    if (oldest) searchCache.delete(oldest)
  }
  searchCache.set(key, { at: Date.now(), list })
  return list
}

const affinityCache = { at: 0, map: new Map<string, number>() }
const AFFINITY_TTL = 5 * 60 * 1000

const getSingerAffinity = async() => {
  if (affinityCache.at && Date.now() - affinityCache.at < AFFINITY_TTL) return affinityCache.map
  const map = new Map<string, number>()
  try {
    const stats = await getListenStats('all')
    const max = stats.artists[0]?.count ?? 0
    if (max > 0) {
      for (const item of stats.artists) map.set(item.name, item.count / max)
    }
  } catch (err) {
    console.warn('[aiRecommend] read affinity failed', err)
  }
  affinityCache.at = Date.now()
  affinityCache.map = map
  return map
}

const collectResults = async(queries: string[]): Promise<Array<{ music: LX.Music.MusicInfoOnline, rank: number }>> => {
  const tasks: Array<{ source: typeof SOURCES[number], query: string }> = []
  for (const query of queries) {
    for (const source of SOURCES) tasks.push({ source, query })
  }
  const results = await mapLimit(tasks, CONCURRENCY, async task => {
    try {
      const list = await searchOne(task.source, task.query, PER_SOURCE_LIMIT)
      return list.map((music, rank) => ({ music, rank }))
    } catch {
      return []
    }
  })
  const flat: Array<{ music: LX.Music.MusicInfoOnline, rank: number }> = []
  for (const list of results) flat.push(...list)
  return flat
}

const collectSeedResults = async(seeds: Array<{ name: string, singer: string }>): Promise<LX.Music.MusicInfoOnline[]> => {
  const found = new Map<string, LX.Music.MusicInfoOnline>()
  const tasks: Array<{ query: string, name: string, singer: string }> = []
  for (const seed of seeds) {
    const query = `${seed.name} ${seed.singer}`.trim()
    if (query) tasks.push({ query, name: seed.name, singer: seed.singer })
  }
  const results = await mapLimit(tasks, CONCURRENCY, async task => {
    const wantName = normalizeText(task.name)
    const wantSinger = normalizeText(task.singer)
    if (!wantName) return []
    const perSource = await mapLimit([...SEED_SOURCES], SEED_SOURCES.length, async source => {
      try {
        return await searchOne(source, task.query, 3)
      } catch {
        return []
      }
    })
    const matched: LX.Music.MusicInfoOnline[] = []
    for (const list of perSource) {
      for (const music of list) {
        const name = normalizeText(music.name)
        const singer = normalizeText(music.singer)
        if (!name) continue
        if (!(name.includes(wantName) || wantName.includes(name))) continue
        if (wantSinger && !(singer.includes(wantSinger) || wantSinger.includes(singer))) continue
        matched.push(music)
      }
    }
    return matched
  })
  for (const list of results) {
    for (const music of list) {
      const key = nameKey(music.name)
      if (key && !found.has(key)) found.set(key, music)
    }
  }
  return [...found.values()]
}

const isValidMusic = (music: LX.Music.MusicInfoOnline) => {
  return Boolean(music.id && music.name && music.source && music.meta)
}

export const searchCandidates = async(
  queries: string[],
  exclude: string[],
  seeds: Array<{ name: string, singer: string }> = [],
  blocked: string[] = [],
): Promise<LX.Ai.Candidate[]> => {
  const [items, seedMusics, affinity] = await Promise.all([
    collectResults(queries),
    collectSeedResults(seeds),
    getSingerAffinity(),
  ])
  for (const music of seedMusics) items.push({ music, rank: 0 })
  const seedKeys = new Set(seedMusics.map(music => nameKey(music.name)))

  const excluded = exclude.map(word => word.toLowerCase()).filter(Boolean)
  const blockedKeys = new Set(blocked)
  const seen = new Map<string, LX.Ai.Candidate>()

  for (const item of items) {
    if (seen.size >= MAX_CANDIDATES) break
    const music = item.music
    if (!isValidMusic(music)) continue
    const text = `${music.name} ${music.singer}`.toLowerCase()
    if (excluded.some(word => text.includes(word))) continue
    if (REJECT_PATTERN.test(text)) continue
    if (!isDurationUsable(parseInterval(music.interval))) continue
    const key = nameKey(music.name)
    if (!key || blockedKeys.has(key)) continue
    const score = scoreCandidate({
      name: music.name,
      singer: music.singer,
      album: music.meta?.albumName,
      interval: music.interval,
      rank: item.rank,
      limit: PER_SOURCE_LIMIT,
      seedHit: seedKeys.has(key),
      affinity: affinity.get(music.singer) ?? 0,
      queries,
    })
    const exist = seen.get(key)
    if (exist) {
      if (score > exist.score) {
        exist.score = score
        exist.music = music
      }
      continue
    }
    seen.set(key, { music, score })
  }

  const sorted = [...seen.values()].sort((a, b) => b.score - a.score)
  const singerCount = new Map<string, number>()
  const diverse: LX.Ai.Candidate[] = []
  for (const item of sorted) {
    const singer = normalizeText(item.music.singer)
    const count = singerCount.get(singer) ?? 0
    if (count >= MAX_PER_SINGER) continue
    singerCount.set(singer, count + 1)
    diverse.push(item)
    if (diverse.length >= MAX_OUTPUT) break
  }
  return diverse
}

const parseJson = <T>(text: string): T | null => {
  const match = /\{[\s\S]*\}/.exec(text)
  if (!match) return null
  try {
    return JSON.parse(match[0]) as T
  } catch {
    return null
  }
}

const asStringArray = (value: unknown): string[] => {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item == 'string').map(item => item.trim()).filter(Boolean)
}

const trimText = (value: unknown, fallback: string) => {
  return typeof value == 'string' && value.trim() ? value.trim() : fallback
}

interface RawIntent {
  title?: unknown
  queries?: unknown
  exclude?: unknown
  summary?: unknown
  seeds?: unknown
}

const parseSeeds = (value: unknown): Array<{ name: string, singer: string }> => {
  if (!Array.isArray(value)) return []
  const seeds: Array<{ name: string, singer: string }> = []
  for (const raw of value) {
    const item = raw as { name?: unknown, singer?: unknown }
    const name = trimText(item.name, '')
    if (!name) continue
    seeds.push({ name, singer: trimText(item.singer, '') })
    if (seeds.length >= 12) break
  }
  return seeds
}

export const parseIntent = async(text: string, chipQueries: string[]): Promise<LX.Ai.Intent> => {
  const hint = chipQueries.length ? `\n已选的标签线索：${chipQueries.join('、')}` : ''
  try {
    const result = await chatCompletion([
      { role: 'system', content: INTENT_SYSTEM },
      { role: 'user', content: `需求：${text}${hint}` },
    ], { json: true, temperature: 0.3, maxTokens: 900 })
    const raw = parseJson<RawIntent>(result.content)
    const queries = asStringArray(raw?.queries).slice(0, 6)
    const seeds = parseSeeds(raw?.seeds)
    if (!raw || (!queries.length && !seeds.length)) throw new Error('解析结果为空')
    return {
      title: trimText(raw.title, text.slice(0, 10)),
      queries: queries.length ? queries : [text],
      exclude: asStringArray(raw.exclude).slice(0, 6),
      limit: DEFAULT_LIMIT,
      summary: trimText(raw.summary, ''),
      seeds,
    }
  } catch (err) {
    console.warn('[aiRecommend] parse intent failed', err)
    const queries = [text, ...chipQueries].map(item => item.trim()).filter(Boolean).slice(0, 6)
    return {
      title: text.slice(0, 10),
      queries,
      exclude: [],
      limit: DEFAULT_LIMIT,
      summary: '',
      seeds: [],
    }
  }
}

interface RawPick {
  i?: unknown
  reason?: unknown
}

interface RawPickResult {
  title?: unknown
  summary?: unknown
  picks?: unknown
}

const fallbackCard = (intent: LX.Ai.Intent, candidates: LX.Ai.Candidate[], offset: number): LX.Ai.SongCard => {
  return nextBatch(intent, candidates, offset)
}

export const pickSongs = async(
  intent: LX.Ai.Intent,
  candidates: LX.Ai.Candidate[],
  offset = 0,
): Promise<LX.Ai.SongCard> => {
  const pool = candidates.slice(offset, offset + PICK_POOL)
  if (!pool.length) return { title: intent.title, summary: intent.summary, items: [] }
  const maxPick = Math.min(intent.limit, MAX_LIMIT, pool.length)
  const listing = pool.map((item, index) => {
    const time = item.music.interval ? ` (${item.music.interval})` : ''
    return `${index + 1}. ${item.music.name} - ${item.music.singer}${time}`
  }).join('\n')
  try {
    const result = await chatCompletion([
      { role: 'system', content: PICK_SYSTEM },
      { role: 'user', content: `需求：${intent.summary || intent.title}\n挑出 ${maxPick} 首。\n候选：\n${listing}` },
    ], { json: true, temperature: 0.4, maxTokens: 1400 })
    const raw = parseJson<RawPickResult>(result.content)
    const picks = Array.isArray(raw?.picks) ? raw.picks as RawPick[] : []
    const items: LX.Ai.SongCardItem[] = []
    const used = new Set<number>()
    const usedNames = new Set<string>()
    for (const pick of picks) {
      if (items.length >= maxPick) break
      const index = Number(pick.i)
      if (!Number.isInteger(index) || index < 1 || index > pool.length) continue
      if (used.has(index)) continue
      const key = nameKey(pool[index - 1].music.name)
      if (!key || usedNames.has(key)) continue
      used.add(index)
      usedNames.add(key)
      const reason = trimText(pick.reason, '')
      items.push(reason ? { music: pool[index - 1].music, reason } : { music: pool[index - 1].music })
    }
    if (!items.length) return fallbackCard(intent, candidates, offset)
    return {
      title: trimText(raw?.title, intent.title),
      summary: trimText(raw?.summary, intent.summary),
      items,
    }
  } catch (err) {
    console.warn('[aiRecommend] pick songs failed', err)
    return fallbackCard(intent, candidates, offset)
  }
}

export const nextBatch = (intent: LX.Ai.Intent, candidates: LX.Ai.Candidate[], offset: number): LX.Ai.SongCard => {
  const size = Math.min(intent.limit, MAX_LIMIT)
  const seen = new Set<string>()
  const items: LX.Ai.SongCardItem[] = []
  for (const item of candidates.slice(offset, offset + size)) {
    const key = nameKey(item.music.name)
    if (!key || seen.has(key)) continue
    seen.add(key)
    items.push({ music: item.music })
  }
  return {
    title: intent.title,
    summary: intent.summary,
    items,
  }
}

export interface RecommendOptions {
  limit?: number
  blocked?: string[]
  onStage?: (stage: 'intent' | 'search' | 'pick') => void
}

export const recommend = async(
  text: string,
  chipQueries: string[],
  chipTitle: string,
  options: RecommendOptions = {},
): Promise<{ result: LX.Ai.Recommendation, candidates: LX.Ai.Candidate[] }> => {
  const limit = Math.min(Math.max(options.limit ?? DEFAULT_LIMIT, MIN_LIMIT), MAX_LIMIT)
  const startTime = Date.now()
  const trimmed = text.trim()
  const demand = trimmed || chipTitle
  const intentTime = Date.now()
  options.onStage?.('intent')
  const intent = await parseIntent(demand, chipQueries)
  intent.limit = limit
  const afterIntent = Date.now()

  if (!trimmed && chipTitle && intent.title.length < 2) intent.title = chipTitle

  options.onStage?.('search')
  const candidates = await searchCandidates(intent.queries, intent.exclude, intent.seeds, options.blocked)
  const afterSearch = Date.now()
  options.onStage?.('pick')
  const card = candidates.length
    ? await pickSongs(intent, candidates)
    : { title: intent.title, summary: intent.summary, items: [] }
  const afterPick = Date.now()

  return {
    result: {
      card,
      intent,
      elapsed: {
        intent: afterIntent - intentTime,
        search: afterSearch - afterIntent,
        pick: afterPick - afterSearch,
        total: afterPick - startTime,
      },
      candidateCount: candidates.length,
    },
    candidates,
  }
}

export const clearAiSearchCache = () => {
  searchCache.clear()
  affinityCache.at = 0
}
