import { getListenHistory, isEffectiveListenHistory, summarizeListenHistory } from '@/utils/listenHistory'

export interface AchievementState {
  id: string
  labelKey: string
  unlocked: boolean
  progress: number
  target: number
}

export interface RetiredSong {
  item: LX.ListenHistory.Item
  count: number
  lastPlayed: number
}

export const getAchievements = async(): Promise<AchievementState[]> => {
  const all = await getListenHistory()
  const summary = summarizeListenHistory(all, 0)
  const maxSongCount = summary.songs[0]?.count ?? 0
  const totalDuration = summary.overview.totalDuration
  const streak = summary.insights.streakDays
  const distinct = summary.songs.length
  const effective = summary.overview.effectiveCount

  const list = [
    { id: 'first', labelKey: 'achievement_first', progress: effective, target: 1 },
    { id: 'song50', labelKey: 'achievement_song50', progress: maxSongCount, target: 50 },
    { id: 'song100', labelKey: 'achievement_song100', progress: maxSongCount, target: 100 },
    { id: 'streak7', labelKey: 'achievement_streak7', progress: streak, target: 7 },
    { id: 'explorer100', labelKey: 'achievement_explorer100', progress: distinct, target: 100 },
    { id: 'hours100', labelKey: 'achievement_hours100', progress: Math.floor(totalDuration / 3600), target: 100 },
  ]
  return list.map(item => ({
    ...item,
    unlocked: item.progress >= item.target,
  }))
}

export const getRetiredSongs = async(): Promise<RetiredSong[]> => {
  const all = await getListenHistory()
  const groups = new Map<string, RetiredSong>()
  for (const item of all) {
    if (!isEffectiveListenHistory(item)) continue
    const key = `${item.source}:${item.id}`
    const group = groups.get(key) ?? { item, count: 0, lastPlayed: 0 }
    group.count += 1
    group.lastPlayed = Math.max(group.lastPlayed, item.playedAt)
    groups.set(key, group)
  }
  const now = Date.now()
  return [...groups.values()]
    .filter(group => group.count >= 50 && now - group.lastPlayed >= 180 * 86400000)
    .sort((a, b) => b.count - a.count)
}
