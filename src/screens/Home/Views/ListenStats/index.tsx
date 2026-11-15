import { memo, useCallback, useEffect, useState } from 'react'
import { ScrollView, TouchableOpacity, View } from 'react-native'
import Text from '@/components/common/Text'
import { useFontSize } from '@/store/common/hook'
import { useTheme } from '@/store/theme/hook'
import { useI18n } from '@/lang'
import { formatPlayTime2 } from '@/utils/common'
import { createStyle } from '@/utils/tools'
import { getListenStats } from '@/utils/listenHistory'

const RANGES: LX.ListenHistory.Range[] = ['week', 'month', 'year', 'all']

const formatDate = (timestamp: number) => {
  const date = new Date(timestamp)
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export default memo(() => {
  const t = useI18n()
  const theme = useTheme()
  const fontSize = useFontSize()
  const [range, setRange] = useState<LX.ListenHistory.Range>('week')
  const [summary, setSummary] = useState<LX.ListenHistory.Summary | null>(null)

  const handleUpdated = useCallback(() => {
    void getListenStats(range).then(data => {
      setSummary(data)
    })
  }, [range])

  useEffect(() => {
    let active = true
    void getListenStats(range).then(data => {
      if (active) setSummary(data)
    })
    global.state_event.on('listenHistoryUpdated', handleUpdated)
    return () => {
      active = false
      global.state_event.off('listenHistoryUpdated', handleUpdated)
    }
  }, [range, handleUpdated])

  const rangeLabels: Record<LX.ListenHistory.Range, string> = {
    week: t('listen_stats_range_week'),
    month: t('listen_stats_range_month'),
    year: t('listen_stats_range_year'),
    all: t('listen_stats_range_all'),
  }
  const overview = summary?.overview
  const cards = [
    { label: t('listen_stats_total_duration'), value: formatPlayTime2(overview?.totalDuration ?? 0) },
    { label: t('listen_stats_effective_count'), value: `${overview?.effectiveCount ?? 0}` },
    { label: t('listen_stats_daily_average'), value: formatPlayTime2(overview?.dailyAverageDuration ?? 0) },
    { label: t('listen_stats_top_singer'), value: overview?.topSinger == null || overview.topSinger === '' ? '-' : overview.topSinger },
  ]

  return (
    <ScrollView style={[styles.container, { backgroundColor: theme['c-content-background'] }]} contentContainerStyle={styles.content}>
      <Text size={18 * fontSize} color={theme['c-primary-font']}>{t('listen_stats_title')}</Text>
      <View style={styles.ranges}>
        {RANGES.map(id => (
          <TouchableOpacity
            key={id}
            style={[styles.rangeButton, range == id && { backgroundColor: theme['c-primary'] }]}
            onPress={() => { setRange(id) }}
          >
            <Text size={13 * fontSize} color={range == id ? theme['c-content-background'] : theme['c-font']}>
              {rangeLabels[id]}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.cards}>
        {cards.map(card => (
          <View key={card.label} style={[styles.card, { backgroundColor: theme['c-primary-light-700-alpha-500'] }]}>
            <Text size={11 * fontSize} color={theme['c-font-label']} numberOfLines={1}>{card.label}</Text>
            <Text size={14 * fontSize} color={theme['c-primary-font']} numberOfLines={1}>{card.value}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.sectionTitle} size={16 * fontSize} color={theme['c-primary-font']}>{t('listen_stats_songs')}</Text>
      {!summary || summary.songs.length == 0
        ? <Text style={styles.empty} size={13 * fontSize} color={theme['c-font-label']}>{t('listen_stats_empty')}</Text>
        : summary.songs.map((song, index) => (
          <View key={`${song.source}:${song.id}`} style={styles.row}>
            <Text size={12 * fontSize} color={theme['c-font-label']}>{index + 1}</Text>
            <View style={styles.rowMain}>
              <Text size={14 * fontSize} numberOfLines={1}>{song.name}</Text>
              <Text size={11 * fontSize} color={theme['c-font-label']} numberOfLines={1}>
                {song.singer} · {t('listen_stats_first_played', { date: formatDate(song.firstPlayedAt) })}
              </Text>
              <View style={[styles.barBg, { backgroundColor: theme['c-primary-light-700-alpha-500'] }]}>
                <View style={[styles.barFill, { backgroundColor: theme['c-primary'], width: `${Math.round(song.ratio * 100)}%` }]} />
              </View>
            </View>
            <Text size={12 * fontSize} color={theme['c-primary']}>{t('listen_stats_times', { count: song.count })}</Text>
          </View>
        ))}
    </ScrollView>
  )
})

const styles = createStyle({
  container: {
    flex: 1,
  },
  content: {
    padding: 15,
  },
  ranges: {
    flexDirection: 'row',
    marginTop: 12,
  },
  rangeButton: {
    paddingTop: 6,
    paddingBottom: 6,
    paddingLeft: 12,
    paddingRight: 12,
    borderRadius: 14,
    marginRight: 8,
  },
  cards: {
    flexDirection: 'row',
    marginTop: 14,
  },
  card: {
    flex: 1,
    marginRight: 6,
    padding: 8,
    borderRadius: 6,
  },
  sectionTitle: {
    marginTop: 20,
    marginBottom: 8,
  },
  empty: {
    paddingTop: 30,
    paddingBottom: 30,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 8,
  },
  rowMain: {
    flex: 1,
    paddingLeft: 10,
    paddingRight: 10,
  },
  barBg: {
    height: 4,
    borderRadius: 2,
    marginTop: 5,
  },
  barFill: {
    height: 4,
    borderRadius: 2,
  },
})
