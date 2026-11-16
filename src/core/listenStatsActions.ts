import { LIST_IDS } from '@/config/constant'
import { addListMusics, createList, getListMusics, getUserLists, setTempList } from '@/core/list'
import { playList } from '@/core/player/player'
import { getListenHistory, getListenStatsForYear, isEffectiveListenHistory } from '@/utils/listenHistory'
import { setMusicList } from '@/utils/listManage'
import { toast } from '@/utils/tools'

export const findListenHistoryMusicInfo = async(id: string, source: string): Promise<LX.Music.MusicInfo | null> => {
  const listIds: string[] = [LIST_IDS.DEFAULT, LIST_IDS.LOVE]
  const userLists = await getUserLists()
  for (const list of userLists) listIds.push(list.id)

  for (const listId of listIds) {
    const musics = await getListMusics(listId)
    const found = musics.find(music => music.id == id && music.source == source)
    if (found) return found
  }
  return null
}

const playInfoList = async(list: LX.Music.MusicInfo[], index = 0) => {
  await setTempList('listen_stats', list as LX.Music.MusicInfoOnline[])
  setMusicList(LIST_IDS.TEMP, list)
  void playList(LIST_IDS.TEMP, Math.min(index, list.length - 1))
}

export const playListenHistorySongs = async(songs: LX.ListenHistory.Song[], index: number): Promise<boolean> => {
  const infos: LX.Music.MusicInfo[] = []
  let playIndex = 0
  for (let i = 0; i < songs.length; i++) {
    const info = await findListenHistoryMusicInfo(songs[i].id, songs[i].source)
    if (!info) continue
    if (i < index) playIndex = infos.length + 1
    infos.push(info)
  }
  if (!infos.length) {
    toast(global.i18n.t('listen_stats_no_playable'))
    return false
  }
  await playInfoList(infos, Math.min(playIndex, infos.length - 1))
  return true
}

export const collectListenHistorySong = async(song: LX.ListenHistory.Song): Promise<boolean> => {
  const info = await findListenHistoryMusicInfo(song.id, song.source)
  if (!info) {
    toast(global.i18n.t('listen_stats_no_playable'))
    return false
  }
  await addListMusics(LIST_IDS.LOVE, [info], 'top')
  toast(global.i18n.t('listen_stats_collect_success'))
  return true
}

export const playHistoryItem = async(item: LX.ListenHistory.Item): Promise<boolean> => {
  const info = await findListenHistoryMusicInfo(item.id, item.source)
  if (!info) {
    toast(global.i18n.t('listen_stats_no_playable'))
    return false
  }
  await playInfoList([info], 0)
  return true
}

export const createAnnualPlaylist = async(year: number): Promise<number> => {
  const stats = await getListenStatsForYear(year)
  const infos: LX.Music.MusicInfo[] = []
  const seen = new Set<string>()
  for (const song of stats.songs.slice(0, 50)) {
    const info = await findListenHistoryMusicInfo(song.id, song.source)
    if (!info || seen.has(info.id)) continue
    seen.add(info.id)
    infos.push(info)
  }
  if (!infos.length) return 0
  await createList({ name: `${year} 年度歌单`, list: infos })
  return infos.length
}

interface HistoryGroup {
  item: LX.ListenHistory.Item
  count: number
  lastPlayed: number
  hours: number[]
}

const groupHistory = (records: LX.ListenHistory.Item[]) => {
  const groups = new Map<string, HistoryGroup>()
  for (const item of records) {
    if (!isEffectiveListenHistory(item)) continue
    const key = `${item.source}:${item.id}`
    const group = groups.get(key) ?? { item, count: 0, lastPlayed: 0, hours: [] }
    group.count += 1
    group.lastPlayed = Math.max(group.lastPlayed, item.playedAt)
    group.hours.push(new Date(item.playedAt).getHours())
    groups.set(key, group)
  }
  return groups
}

export const getRadioSongs = async(mode: 'radio' | 'inertia'): Promise<LX.Music.MusicInfo[]> => {
  const groups = [...groupHistory(await getListenHistory()).values()]
  const now = Date.now()
  const currentHour = new Date(now).getHours()
  const day = 86400000
  const selected = groups.filter(group => {
    if (group.count < 2) return false
    if (mode == 'radio') return now - group.lastPlayed > 30 * day
    return now - group.lastPlayed > 3 * day && group.hours.some(hour => Math.abs(hour - currentHour) <= 2)
  }).sort((a, b) => b.count - a.count)

  const infos: LX.Music.MusicInfo[] = []
  for (const group of selected.slice(0, 20)) {
    const info = await findListenHistoryMusicInfo(group.item.id, group.item.source)
    if (info) infos.push(info)
  }
  return infos
}

export const playRadioSongs = async(mode: 'radio' | 'inertia'): Promise<number> => {
  const infos = await getRadioSongs(mode)
  if (!infos.length) {
    toast(global.i18n.t('listen_stats_no_radio'))
    return 0
  }
  await playInfoList(infos, 0)
  return infos.length
}
