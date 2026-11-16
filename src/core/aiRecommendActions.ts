import { LIST_IDS } from '@/config/constant'
import { addListMusics, createList, setTempList } from '@/core/list'
import { addTempPlayList } from '@/core/player/tempPlayList'
import { playList } from '@/core/player/player'
import { setMusicList } from '@/utils/listManage'

const AI_LIST_ID = 'ai-recommend'
let lastPlayAt = 0

export const playAiCard = async(card: LX.Ai.SongCard, index = 0): Promise<boolean> => {
  const list = card.items.map(item => item.music)
  if (!list.length) return false
  if (Date.now() - lastPlayAt < 300) return false
  lastPlayAt = Date.now()

  await setTempList(AI_LIST_ID, list as LX.Music.MusicInfoOnline[])
  setMusicList(LIST_IDS.TEMP, list)
  void playList(LIST_IDS.TEMP, Math.min(index, list.length - 1))
  return true
}

export const enqueueAiCard = (card: LX.Ai.SongCard) => {
  if (!card.items.length) return
  addTempPlayList(card.items.map(item => ({
    musicInfo: item.music,
    listId: null,
    isTop: false,
  })))
}

export const saveAiCardAsList = async(card: LX.Ai.SongCard): Promise<string> => {
  if (!card.items.length) return ''
  await createList({
    name: card.title,
    list: card.items.map(item => item.music),
  })
  return card.title
}

export const collectAiSong = async(song: LX.Ai.SongCardItem) => {
  await addListMusics(LIST_IDS.LOVE, [song.music], 'top')
}
