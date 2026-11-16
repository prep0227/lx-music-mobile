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

export const isEffectiveListenHistory = (item: LX.ListenHistory.Item) => item.duration >= 30 || item.completed === 1

const getDateKey = (timestamp: number) => {
  const date = new Date(timestamp)
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

const getStreakDays = (dates: Set<string>, now: number) => {
  const cursor = new Date(now)
  cursor.setHours(0, 0, 0, 0)
  if (!dates.has(getDateKey(cursor.getTime()))) cursor.setDate(cursor.getDate() - 1)
  let streak = 0
  while (dates.has(getDateKey(cursor.getTime()))) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

export const summarizeListenHistory = (
  all: LX.ListenHistory.Item[],
  start: number,
  now = Date.now(),
  end = Number.POSITIVE_INFINITY,
): LX.ListenHistory.Summary => {
  const effective = all.filter(item => item.playedAt >= start && item.playedAt < end && isEffectiveListenHistory(item))
  const effectiveCount = effective.length
  const totalDuration = effective.reduce((sum, item) => sum + item.duration, 0)

  const firstPlayed = new Map<string, number>()
  let firstRecordAt: number | null = null
  for (const item of all) {
    const key = `${item.source}:${item.id}`
    const first = firstPlayed.get(key)
    if (first == null || item.playedAt < first) firstPlayed.set(key, item.playedAt)
    if (firstRecordAt == null || item.playedAt < firstRecordAt) firstRecordAt = item.playedAt
  }

  const songStats = new Map<string, LX.ListenHistory.Song>()
  const artistStats = new Map<string, LX.ListenHistory.NamedStat>()
  const albumStats = new Map<string, LX.ListenHistory.NamedStat>()
  const dailyStats = new Map<string, LX.ListenHistory.DailyStat>()
  const activeDays = new Set<string>()
  const hourly = new Array<number>(24).fill(0)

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

    if (item.singer) {
      const artist = artistStats.get(item.singer) ?? { name: item.singer, count: 0, duration: 0, ratio: 0 }
      artist.count += 1
      artist.duration += item.duration
      artistStats.set(item.singer, artist)
    }

    if (item.album) {
      const album = albumStats.get(item.album) ?? { name: item.album, count: 0, duration: 0, ratio: 0 }
      album.count += 1
      album.duration += item.duration
      albumStats.set(item.album, album)
    }

    const dateKey = getDateKey(item.playedAt)
    const daily = dailyStats.get(dateKey) ?? { date: dateKey, count: 0, duration: 0 }
    daily.count += 1
    daily.duration += item.duration
    dailyStats.set(dateKey, daily)
    activeDays.add(dateKey)
    hourly[new Date(item.playedAt).getHours()] += 1
  }

  const toNamedStat = (stat: LX.ListenHistory.NamedStat): LX.ListenHistory.NamedStat => ({
    ...stat,
    ratio: effectiveCount == 0 ? 0 : stat.count / effectiveCount,
  })
  const songs = [...songStats.values()].sort((a, b) => b.count - a.count || b.duration - a.duration)
  for (const song of songs) song.ratio = effectiveCount == 0 ? 0 : song.count / effectiveCount
  const artists = [...artistStats.values()].map(toNamedStat).sort((a, b) => b.count - a.count || b.duration - a.duration)
  const albums = [...albumStats.values()].map(toNamedStat).sort((a, b) => b.count - a.count || b.duration - a.duration)
  const daily = [...dailyStats.values()].sort((a, b) => a.date.localeCompare(b.date))

  const allEffectiveDates = new Set(all.filter(isEffectiveListenHistory).map(item => getDateKey(item.playedAt)))
  const completedCount = all.filter(item => item.completed === 1).length
  const skipCount = all.filter(item => !isEffectiveListenHistory(item)).length
  const newSongCount = songs.filter(song => song.firstPlayedAt >= start).length

  return {
    overview: {
      totalDuration,
      effectiveCount,
      dailyAverageDuration: activeDays.size == 0 ? 0 : Math.round(totalDuration / activeDays.size),
      topSinger: artists[0]?.name ?? '',
    },
    songs,
    artists,
    albums,
    hourly,
    daily,
    insights: {
      completionRate: all.length == 0 ? 0 : completedCount / all.length,
      repeatRate: effectiveCount == 0 ? 0 : 1 - songStats.size / effectiveCount,
      explorationRate: songStats.size == 0 ? 0 : newSongCount / songStats.size,
      skipRate: all.length == 0 ? 0 : skipCount / all.length,
      streakDays: getStreakDays(allEffectiveDates, now),
      firstRecordAt,
    },
  }
}

export const getListenStats = async(range: LX.ListenHistory.Range): Promise<LX.ListenHistory.Summary> => {
  return summarizeListenHistory(await getListenHistory(), getRangeStart(range, Date.now()))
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
  const start = new Date(year, 0, 1).getTime()
  const end = new Date(year + 1, 0, 1).getTime()
  return summarizeListenHistory(await getListenHistory(), start, Date.now(), end)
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
