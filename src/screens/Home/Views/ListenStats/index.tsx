import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { ScrollView, TouchableOpacity, View } from 'react-native'
import Text from '@/components/common/Text'
import { useFontSize } from '@/store/common/hook'
import { useSettingValue } from '@/store/setting/hook'
import { useTheme } from '@/store/theme/hook'
import { useI18n } from '@/lang'
import { collectListenHistorySong, playListenHistorySongs } from '@/core/listenStatsActions'
import { formatPlayTime2 } from '@/utils/common'
import { createStyle } from '@/utils/tools'
import { getListenJourney, getListenStats } from '@/utils/listenHistory'
import Extra from './Extra'
import Milestones from './Milestones'

const RANGES: LX.ListenHistory.Range[] = ['week', 'month', 'year', 'all']

const pad = (value: number) => `${value}`.padStart(2, '0')

const formatDate = (timestamp: number) => {
  const date = new Date(timestamp)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

const formatDateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

const toPercent = (value: number): `${number}%` => `${Math.round(value * 100)}%`

interface RankingItem {
  key: string
  name: string
  sub: string
  count: number
  duration: number
  ratio: number
}

export default memo(() => {
  const t = useI18n()
  const theme = useTheme()
  const fontSize = useFontSize()
  const hideAchievements = useSettingValue('player.isHideListenStatsAchievements')
  const [range, setRange] = useState<LX.ListenHistory.Range>('week')
  const [tab, setTab] = useState<'songs' | 'artists' | 'albums'>('songs')
  const [summary, setSummary] = useState<LX.ListenHistory.Summary | null>(null)
  const [selectedSong, setSelectedSong] = useState<LX.ListenHistory.Song | null>(null)
  const [journey, setJourney] = useState<LX.ListenHistory.Journey | null>(null)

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
  const tabs = [
    { id: 'songs' as const, label: t('listen_stats_tab_songs') },
    { id: 'artists' as const, label: t('listen_stats_tab_artists') },
    { id: 'albums' as const, label: t('listen_stats_tab_albums') },
  ]
  const overview = summary?.overview
  const cards = [
    { label: t('listen_stats_total_duration'), value: formatPlayTime2(overview?.totalDuration ?? 0) },
    { label: t('listen_stats_effective_count'), value: `${overview?.effectiveCount ?? 0}` },
    { label: t('listen_stats_daily_average'), value: formatPlayTime2(overview?.dailyAverageDuration ?? 0) },
    { label: t('listen_stats_top_singer'), value: overview?.topSinger == null || overview.topSinger === '' ? '-' : overview.topSinger },
  ]

  let ranking: RankingItem[] = []
  if (summary) {
    if (tab == 'songs') {
      ranking = summary.songs.map(song => ({
        key: `${song.source}:${song.id}`,
        name: song.name,
        sub: `${song.singer} · ${t('listen_stats_first_played', { date: formatDate(song.firstPlayedAt) })}`,
        count: song.count,
        duration: song.duration,
        ratio: song.ratio,
      }))
    } else {
      ranking = (tab == 'artists' ? summary.artists : summary.albums).map(item => ({
        key: `${tab}:${item.name}`,
        name: item.name,
        sub: t('listen_stats_duration', { time: formatPlayTime2(item.duration) }),
        count: item.count,
        duration: item.duration,
        ratio: item.ratio,
      }))
    }
  }

  const calendarDays = useMemo(() => {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    start.setDate(start.getDate() - 83)
    start.setDate(start.getDate() - start.getDay())
    const counts = new Map(summary?.daily.map(day => [day.date, day.count]) ?? [])
    const days: Array<{ date: string, count: number }> = []
    for (let i = 0; i < 84; i++) {
      const date = new Date(start)
      date.setDate(start.getDate() + i)
      const key = formatDateKey(date)
      days.push({ date: key, count: counts.get(key) ?? 0 })
    }
    return days
  }, [summary])
  const maxHourly = Math.max(1, ...(summary?.hourly ?? [0]))
  const maxCalendar = Math.max(1, ...calendarDays.map(day => day.count))
  const insights = summary?.insights

  const handleSelectSong = (song: LX.ListenHistory.Song) => {
    setSelectedSong(song)
    void getListenJourney(song.source, song.id).then(data => {
      setJourney(data)
    })
  }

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

      <Text style={styles.sectionTitle} size={16 * fontSize} color={theme['c-primary-font']}>{t('listen_stats_hourly')}</Text>
      <View style={styles.hourly}>
        {(summary?.hourly ?? new Array<number>(24).fill(0)).map((count, hour) => (
          <View key={hour} style={styles.hourItem}>
            <View style={[styles.hourBar, { height: Math.max(2, count / maxHourly * 60), backgroundColor: theme['c-primary'] }]} />
            <Text size={8 * fontSize} color={theme['c-font-label']}>{hour % 4 == 0 ? hour : ''}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.sectionTitle} size={16 * fontSize} color={theme['c-primary-font']}>{t('listen_stats_calendar')}</Text>
      <View style={styles.calendar}>
        {[0, 1, 2, 3, 4, 5, 6].map(weekday => (
          <View key={weekday} style={styles.calendarRow}>
            {calendarDays.filter((_, index) => index % 7 == weekday).map(day => (
              <View
                key={day.date}
                style={[styles.calendarCell, {
                  backgroundColor: theme['c-primary-light-700-alpha-500'],
                  opacity: day.count == 0 ? 0.5 : 0.5 + day.count / maxCalendar * 0.5,
                }]}
              />
            ))}
          </View>
        ))}
      </View>

      <Text style={styles.sectionTitle} size={16 * fontSize} color={theme['c-primary-font']}>{t('listen_stats_insights')}</Text>
      <View style={styles.insights}>
        {[
          { label: t('listen_stats_completion'), value: toPercent(insights?.completionRate ?? 0) },
          { label: t('listen_stats_repeat'), value: toPercent(insights?.repeatRate ?? 0) },
          { label: t('listen_stats_exploration'), value: toPercent(insights?.explorationRate ?? 0) },
          { label: t('listen_stats_skip'), value: toPercent(insights?.skipRate ?? 0) },
          { label: t('listen_stats_streak'), value: `${insights?.streakDays ?? 0}` },
          { label: t('listen_stats_first_record'), value: insights?.firstRecordAt ? formatDate(insights.firstRecordAt) : '-' },
        ].map(item => (
          <View key={item.label} style={styles.insightItem}>
            <Text size={11 * fontSize} color={theme['c-font-label']}>{item.label}</Text>
            <Text size={13 * fontSize} color={theme['c-primary-font']}>{item.value}</Text>
          </View>
        ))}
      </View>

      <Milestones />
      <View style={styles.tabBar}>
        {tabs.map(item => (
          <TouchableOpacity
            key={item.id}
            style={[styles.tabButton, tab == item.id && { backgroundColor: theme['c-primary'] }]}
            onPress={() => { setTab(item.id) }}
          >
            <Text size={12 * fontSize} color={tab == item.id ? theme['c-content-background'] : theme['c-font']}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {ranking.length == 0
        ? <Text style={styles.empty} size={13 * fontSize} color={theme['c-font-label']}>{t('listen_stats_empty')}</Text>
        : ranking.map((item, index) => (
          <View key={item.key}>
            <TouchableOpacity style={styles.row} onPress={() => {
              if (tab != 'songs') return
              const song = summary?.songs[index]
              if (song) handleSelectSong(song)
            }}>
              <Text size={12 * fontSize} color={theme['c-font-label']}>{hideAchievements ? '' : index + 1}</Text>
              <View style={styles.rowMain}>
                <Text size={14 * fontSize} numberOfLines={1}>{item.name}</Text>
                <Text size={11 * fontSize} color={theme['c-font-label']} numberOfLines={1}>{item.sub}</Text>
                {!hideAchievements && (
                  <View style={[styles.barBg, { backgroundColor: theme['c-primary-light-700-alpha-500'] }]}>
                    <View style={[styles.barFill, { backgroundColor: theme['c-primary'], width: toPercent(item.ratio) }]} />
                  </View>
                )}
              </View>
              <Text size={12 * fontSize} color={theme['c-primary']}>{t('listen_stats_times', { count: item.count })}</Text>
            </TouchableOpacity>
            {tab == 'songs' && selectedSong && summary?.songs[index] == selectedSong && journey && (
              <View style={[styles.journey, { backgroundColor: theme['c-primary-light-700-alpha-500'] }]}>
                <Text size={13 * fontSize} color={theme['c-primary-font']}>
                  {t('listen_stats_journey', { name: journey.name, count: journey.count })}
                </Text>
                <Text size={11 * fontSize} color={theme['c-font-label']}>
                  {t('listen_stats_duration', { time: formatPlayTime2(journey.duration) })} · {t('listen_stats_first_played', { date: formatDate(journey.firstPlayedAt) })}
                </Text>
                {journey.records.slice(0, 5).map((record, i) => (
                  <Text key={i} size={11 * fontSize} color={theme['c-font']}>
                    {formatDate(record.playedAt)} · {formatPlayTime2(record.duration)}{record.completed == 1 ? ' ✓' : ''}
                  </Text>
                ))}
                <View style={styles.journeyActions}>
                  <TouchableOpacity onPress={() => { void playListenHistorySongs(summary.songs, index) }}>
                    <Text size={12 * fontSize} color={theme['c-primary-font']}>{t('listen_stats_play')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => { void collectListenHistorySong(selectedSong) }}>
                    <Text size={12 * fontSize} color={theme['c-primary-font']}>{t('listen_stats_collect')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => { setSelectedSong(null) }}>
                    <Text size={12 * fontSize} color={theme['c-font-label']}>{t('listen_stats_close')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        ))}
      <Extra summary={summary} />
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
  hourly: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 80,
  },
  hourItem: {
    alignItems: 'center',
    width: 20,
  },
  hourBar: {
    width: 10,
    marginBottom: 2,
  },
  calendar: {
    marginTop: 2,
  },
  calendarRow: {
    flexDirection: 'row',
    marginBottom: 3,
  },
  calendarCell: {
    width: 12,
    height: 12,
    borderRadius: 2,
    marginRight: 3,
  },
  insights: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  insightItem: {
    width: '50%',
    paddingTop: 4,
    paddingBottom: 4,
  },
  tabBar: {
    flexDirection: 'row',
    marginTop: 20,
    marginBottom: 8,
  },
  tabButton: {
    paddingTop: 5,
    paddingBottom: 5,
    paddingLeft: 12,
    paddingRight: 12,
    borderRadius: 12,
    marginRight: 8,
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
  journey: {
    padding: 10,
    borderRadius: 6,
    marginBottom: 8,
  },
  journeyActions: {
    flexDirection: 'row',
    marginTop: 8,
  },
})
