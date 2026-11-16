import { storageDataPrefix } from '@/config/constant'
import { getData, removeData, saveData } from '@/plugins/storage'
import { getRangeStart, isEffectiveListenHistory, summarizeListenHistory } from '@/utils/listenStatsCore'

export { isEffectiveListenHistory, summarizeListenHistory }

const historyPrefix = storageDataPrefix.listenHistory
const monthsKey = storageDataPrefix.listenHistoryMonths

let writeQueue: Promise<void> = Promise.resolve()
const statsCache = new Map<string, LX.ListenHistory.Summary>()

const buildMonthKey = (timestamp: number) => {
  const date = new Date(timestamp)
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  return `${historyPrefix}${date.getFullYear()}-${month}`
}

export const getListenHistoryMonths = async(): Promise<string[]> => {
  return await getData<string[]>(monthsKey) ?? []
}

const append = async(item: LX.ListenHistory.Item) => {
  const monthKey = buildMonthKey(item.playedAt)
  const records = await getData<LX.ListenHistory.Item[]>(monthKey) ?? []
  records.push(item)
  await saveData(monthKey, records)
  statsCache.clear()

  const months = await getListenHistoryMonths()
  const month = monthKey.substring(historyPrefix.length)
  if (!months.includes(month)) {
    months.push(month)
    await saveData(monthsKey, months)
  }
}

export const appendListenHistory = async(item: LX.ListenHistory.Item): Promise<void> => {
  writeQueue = writeQueue.catch((err) => {
    console.warn('[listenHistory] write failed', err)
  }).then(async() => {
    await append(item)
  })
  await writeQueue
}

export const getListenHistory = async(month?: string): Promise<LX.ListenHistory.Item[]> => {
  const months = month == null ? await getListenHistoryMonths() : [month]
  const result: LX.ListenHistory.Item[] = []
  for (const m of months) {
    const group = await getData<LX.ListenHistory.Item[]>(historyPrefix + m)
    if (group) result.push(...group)
  }
  return result
}

export const getListenHistoryCount = async(): Promise<number> => {
  return (await getListenHistory()).length
}

export const clearListenHistory = async(): Promise<void> => {
  const months = await getListenHistoryMonths()
  for (const m of months) {
    await removeData(historyPrefix + m)
  }
  await removeData(monthsKey)
  statsCache.clear()
}

export const getListenStats = async(range: LX.ListenHistory.Range): Promise<LX.ListenHistory.Summary> => {
  const cached = statsCache.get(range)
  if (cached) return cached
  const result = summarizeListenHistory(await getListenHistory(), getRangeStart(range, Date.now()))
  statsCache.set(range, result)
  return result
}

export const getListenSongCount = async(id: string, name?: string, singer?: string): Promise<number> => {
  const all = await getListenHistory()
  return all.filter(item => {
    if (!isEffectiveListenHistory(item)) return false
    if (item.id == id) return true
    return Boolean(name && item.name == name && (!singer || item.singer == singer))
  }).length
}

export const getListenStatsForYear = async(year: number): Promise<LX.ListenHistory.Summary> => {
  const key = `year:${year}`
  const cached = statsCache.get(key)
  if (cached) return cached
  const start = new Date(year, 0, 1).getTime()
  const end = new Date(year + 1, 0, 1).getTime()
  const result = summarizeListenHistory(await getListenHistory(), start, Date.now(), end)
  statsCache.set(key, result)
  return result
}

export const getListenJourney = async(source: string, id: string): Promise<LX.ListenHistory.Journey | null> => {
  const records = (await getListenHistory())
    .filter(item => item.source == source && item.id == id)
    .sort((a, b) => b.playedAt - a.playedAt)
  if (!records.length) return null

  const effective = records.filter(isEffectiveListenHistory)
  return {
    key: `${source}:${id}`,
    name: records[0].name,
    singer: records[0].singer,
    count: effective.length,
    duration: effective.reduce((sum, item) => sum + item.duration, 0),
    firstPlayedAt: records.reduce((min, item) => Math.min(min, item.playedAt), records[0].playedAt),
    records: records.slice(0, 30).map(item => ({
      playedAt: item.playedAt,
      duration: item.duration,
      completed: item.completed,
    })),
  }
}
