import { LIST_IDS } from '@/config/constant'
import { addListMusics, getListMusics, getUserLists, setTempList } from '@/core/list'
import { playList } from '@/core/player/player'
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

  await setTempList('listen_stats', infos as LX.Music.MusicInfoOnline[])
  void playList(LIST_IDS.TEMP, Math.min(playIndex, infos.length - 1))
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
