import { storageDataPrefix } from '@/config/constant'
import { getData, removeData, saveData } from '@/plugins/storage'

const historyPrefix = storageDataPrefix.listenHistory
const monthsKey = storageDataPrefix.listenHistoryMonths

let writeQueue: Promise<void> = Promise.resolve()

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
}

const getRangeStart = (range: LX.ListenHistory.Range, now: number) => {
  const date = new Date(now)
  switch (range) {
    case 'week': {
      const day = date.getDay() || 7
      date.setHours(0, 0, 0, 0)
      date.setDate(date.getDate() - day + 1)
      return date.getTime()
    }
    case 'month':
      date.setDate(1)
      date.setHours(0, 0, 0, 0)
      return date.getTime()
    case 'year':
      date.setMonth(0, 1)
      date.setHours(0, 0, 0, 0)
      return date.getTime()
    default:
      return 0
  }
}

const isEffective = (item: LX.ListenHistory.Item) => item.duration >= 30 || item.completed === 1

export const getListenStats = async(range: LX.ListenHistory.Range): Promise<LX.ListenHistory.Summary> => {
  const all = await getListenHistory()
  const start = getRangeStart(range, Date.now())
  const effective = all.filter(item => item.playedAt >= start && isEffective(item))

  const totalDuration = effective.reduce((sum, item) => sum + item.duration, 0)
  const activeDays = new Set(effective.map(item => new Date(item.playedAt).toDateString())).size

  const singerCounts = new Map<string, number>()
  for (const item of effective) {
    singerCounts.set(item.singer, (singerCounts.get(item.singer) ?? 0) + 1)
  }
  let topSinger = ''
  let topSingerCount = 0
  for (const [singer, count] of singerCounts) {
    if (count > topSingerCount) {
      topSinger = singer
      topSingerCount = count
    }
  }

  const firstPlayed = new Map<string, number>()
  for (const item of all) {
    const key = `${item.source}:${item.id}`
    const first = firstPlayed.get(key)
    if (first == null || item.playedAt < first) firstPlayed.set(key, item.playedAt)
  }

  const songStats = new Map<string, LX.ListenHistory.Song>()
  for (const item of effective) {
    const key = `${item.source}:${item.id}`
    let song = songStats.get(key)
    if (!song) {
      song = {
        id: item.id,
        source: item.source,
        name: item.name,
        singer: item.singer,
        count: 0,
        duration: 0,
        firstPlayedAt: firstPlayed.get(key) ?? item.playedAt,
        ratio: 0,
      }
      songStats.set(key, song)
    }
    song.count += 1
    song.duration += item.duration
  }

  const songs = [...songStats.values()].sort((a, b) => b.count - a.count || b.duration - a.duration)
  for (const song of songs) song.ratio = effective.length == 0 ? 0 : song.count / effective.length

  return {
    overview: {
      totalDuration,
      effectiveCount: effective.length,
      dailyAverageDuration: activeDays == 0 ? 0 : Math.round(totalDuration / activeDays),
      topSinger,
    },
    songs,
  }
}
