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

export const getRangeStart = (range: LX.ListenHistory.Range, now: number) => {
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
