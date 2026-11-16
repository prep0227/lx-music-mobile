import { memo, useEffect, useState } from 'react'
import { TouchableOpacity, View } from 'react-native'
import Text from '@/components/common/Text'
import { playHistoryItem } from '@/core/listenStatsActions'
import { useI18n } from '@/lang'
import { useFontSize } from '@/store/common/hook'
import { useSettingValue } from '@/store/setting/hook'
import { useTheme } from '@/store/theme/hook'
import { getAchievements, getRetiredSongs, type AchievementState, type RetiredSong } from '@/utils/listenAchievements'
import { getListenStats } from '@/utils/listenHistory'
import { createStyle } from '@/utils/tools'

const formatDate = (timestamp: number) => {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, '0')}-${`${date.getDate()}`.padStart(2, '0')}`
}

export default memo(() => {
  const t = useI18n()
  const theme = useTheme()
  const fontSize = useFontSize()
  const hideAchievements = useSettingValue('player.isHideListenStatsAchievements')
  const [achievements, setAchievements] = useState<AchievementState[]>([])
  const [retired, setRetired] = useState<RetiredSong[]>([])
  const [allSummary, setAllSummary] = useState<LX.ListenHistory.Summary | null>(null)

  useEffect(() => {
    let active = true
    const load = () => {
      void Promise.all([getAchievements(), getRetiredSongs(), getListenStats('all')]).then(([badges, retiredSongs, stats]) => {
        if (!active) return
        setAchievements(badges)
        setRetired(retiredSongs)
        setAllSummary(stats)
      })
    }
    load()
    global.state_event.on('listenHistoryUpdated', load)
    return () => {
      active = false
      global.state_event.off('listenHistoryUpdated', load)
    }
  }, [])

  const activeDays = new Set((allSummary?.daily ?? [])
    .filter(day => Date.now() - new Date(`${day.date}T00:00:00`).getTime() < 30 * 86400000)
    .map(day => day.date))
  const silentDays = Math.max(0, 30 - activeDays.size)

  return (
    <View style={styles.container}>
      {!hideAchievements && (
        <>
          <Text size={16 * fontSize} color={theme['c-primary-font']} style={styles.title}>{t('listen_stats_achievements')}</Text>
          <View style={styles.badges}>
            {achievements.map(item => (
              <View
                key={item.id}
                style={[styles.badge, { backgroundColor: item.unlocked ? theme['c-primary'] : theme['c-primary-light-700-alpha-500'] }]}
              >
                <Text size={11 * fontSize} color={item.unlocked ? theme['c-content-background'] : theme['c-font-label']} numberOfLines={1}>
                  {t(item.labelKey as never)}
                </Text>
                <Text size={9 * fontSize} color={item.unlocked ? theme['c-content-background'] : theme['c-font-label']}>
                  {Math.min(item.progress, item.target)}/{item.target}
                </Text>
              </View>
            ))}
          </View>
        </>
      )}

      <Text size={16 * fontSize} color={theme['c-primary-font']} style={styles.title}>{t('listen_stats_silent_calendar')}</Text>
      <Text size={12 * fontSize} color={theme['c-font-label']}>
        {t('listen_stats_silent_days', { count: silentDays })}
      </Text>

      {retired.length > 0 && (
        <>
          <Text size={16 * fontSize} color={theme['c-primary-font']} style={styles.title}>{t('listen_stats_retired')}</Text>
          {retired.slice(0, 5).map(item => (
            <View key={`${item.item.source}:${item.item.id}`} style={[styles.retired, { backgroundColor: theme['c-primary-light-700-alpha-500'] }]}>
              <View style={styles.retiredMain}>
                <Text size={13 * fontSize} numberOfLines={1}>{item.item.name}</Text>
                <Text size={11 * fontSize} color={theme['c-font-label']}>
                  {t('listen_stats_retired_detail', { count: item.count, date: formatDate(item.lastPlayed) })}
                </Text>
              </View>
              <TouchableOpacity onPress={() => { void playHistoryItem(item.item) }}>
                <Text size={12 * fontSize} color={theme['c-primary-font']}>{t('listen_stats_replay')}</Text>
              </TouchableOpacity>
            </View>
          ))}
        </>
      )}
    </View>
  )
})

const styles = createStyle({
  container: {
    marginTop: 20,
  },
  title: {
    marginTop: 14,
    marginBottom: 8,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  badge: {
    width: '31%',
    marginRight: '2%',
    marginBottom: 6,
    padding: 6,
    borderRadius: 5,
  },
  retired: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 5,
    marginBottom: 6,
  },
  retiredMain: {
    flex: 1,
  },
})
