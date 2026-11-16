import { memo, useEffect, useState } from 'react'
import Text from '@/components/common/Text'
import { useI18n } from '@/lang'
import { usePlayerMusicInfo } from '@/store/player/hook'
import { useTheme } from '@/store/theme/hook'
import { getListenSongCount } from '@/utils/listenHistory'

export default memo(() => {
  const t = useI18n()
  const theme = useTheme()
  const musicInfo = usePlayerMusicInfo()
  const [count, setCount] = useState(0)

  useEffect(() => {
    let active = true
    const load = () => {
      if (!musicInfo.id) {
        setCount(0)
        return
      }
      void getListenSongCount(musicInfo.id, musicInfo.name, musicInfo.singer).then(value => {
        if (active) setCount(value)
      })
    }
    load()
    global.state_event.on('listenHistoryUpdated', load)
    return () => {
      active = false
      global.state_event.off('listenHistoryUpdated', load)
    }
  }, [musicInfo.id, musicInfo.name, musicInfo.singer])

  if (!count) return null
  return <Text size={11} color={theme['c-font-label']}>{t('play_detail_listen_count', { count })}</Text>
})
