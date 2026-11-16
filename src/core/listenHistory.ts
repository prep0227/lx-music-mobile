import BackgroundTimer from 'react-native-background-timer'
import playerState from '@/store/player/state'
import settingState from '@/store/setting/state'
import {
  appendListenHistory,
  clearListenHistory,
  getListenHistoryCount,
  getListenSongCount,
} from '@/utils/listenHistory'
import { toast } from '@/utils/tools'

interface Session {
  key: string
  item: LX.ListenHistory.Item
  accumulated: number
  resumeAt: number | null
  nearEnd: boolean
}

let session: Session | null = null
let enabled = true
let progressTimer: number | null = null

const getMusicInfo = () => {
  const playMusicInfo = playerState.playMusicInfo
  if (!playMusicInfo.musicInfo) return null
  return 'progress' in playMusicInfo.musicInfo
    ? playMusicInfo.musicInfo.metadata.musicInfo
    : playMusicInfo.musicInfo
}

const buildItem = (): LX.ListenHistory.Item | null => {
  const musicInfo = getMusicInfo()
  if (!musicInfo?.id) return null

  return {
    id: musicInfo.id,
    source: musicInfo.source ?? 'local',
    name: musicInfo.name,
    singer: musicInfo.singer,
    album: musicInfo.meta?.albumName ?? '',
    interval: musicInfo.interval ?? '',
    meta: {
      picUrl: musicInfo.meta?.picUrl ?? undefined,
    },
    playedAt: Date.now(),
    duration: 0,
    completed: 0,
    listId: playerState.playMusicInfo.listId,
  }
}

// 把本次恢复播放后的真实播放秒数计入会话
const settleElapsed = () => {
  if (session?.resumeAt == null) return
  const elapsed = Math.round((Date.now() - session.resumeAt) / 1000)
  session.accumulated += Math.min(Math.max(elapsed, 0), 3600)
  session.resumeAt = null
}

export const finalizeListenHistorySession = (completed = false) => {
  if (!session) return
  settleElapsed()
  const finished = session
  session = null
  if (!enabled || finished.accumulated <= 0) return

  finished.item.duration = finished.accumulated
  finished.item.completed = completed || finished.nearEnd ? 1 : 0
  console.log('[listenHistory] saved', finished.item.name, finished.item.duration, finished.item.completed)
  void appendListenHistory(finished.item).then(async() => {
    global.state_event.listenHistoryUpdated()
    const count = await getListenSongCount(finished.item.id, finished.item.name, finished.item.singer)
    if (count == 50 || count == 100) toast(global.i18n.t('listen_stats_milestone', { count }))
  })
}

const startOrResume = () => {
  if (!enabled) return
  const item = buildItem()
  if (!item) return

  const key = `${item.source}:${item.id}`
  if (session && session.key !== key) finalizeListenHistorySession()
  if (!session) session = { key, item, accumulated: 0, resumeAt: null, nearEnd: false }
  if (session.resumeAt == null) session.resumeAt = Date.now()
}

const pauseSession = () => {
  settleElapsed()
}

// 自然播完没有独立事件，用进度接近末尾来标记
const checkProgress = () => {
  if (!session || !enabled) return
  const { nowPlayTime, maxPlayTime } = playerState.progress
  if (maxPlayTime > 0 && nowPlayTime >= maxPlayTime - 1.5) session.nearEnd = true
}

const handleConfigUpdated: typeof global.state_event.configUpdated = (keys) => {
  if (!keys.includes('player.isEnableListenStats')) return
  enabled = settingState.setting['player.isEnableListenStats']
  if (!enabled) finalizeListenHistorySession()
}

export const registerListenHistory = () => {
  enabled = settingState.setting['player.isEnableListenStats']

  global.app_event.on('play', startOrResume)
  global.app_event.on('pause', pauseSession)
  global.app_event.on('playerPause', pauseSession)
  global.app_event.on('musicToggled', () => { finalizeListenHistorySession() })
  global.app_event.on('stop', () => { finalizeListenHistorySession() })
  global.app_event.on('error', () => { finalizeListenHistorySession() })
  global.app_event.on('playerEnded', () => { finalizeListenHistorySession(true) })
  global.state_event.on('configUpdated', handleConfigUpdated)

  if (progressTimer == null) {
    progressTimer = BackgroundTimer.setInterval(checkProgress, 1000)
  }
}

export const getListenHistoryItemCount = getListenHistoryCount

export const clearAllListenHistory = async(): Promise<void> => {
  finalizeListenHistorySession()
  await clearListenHistory()
  global.state_event.listenHistoryUpdated()
}
