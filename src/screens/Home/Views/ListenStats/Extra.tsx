import { memo, useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import Text from '@/components/common/Text'
import Button from '@/components/common/Button'
import ChoosePath, { type ChoosePathType, type ReadOptions } from '@/components/common/ChoosePath'
import { createAnnualPlaylist, playRadioSongs } from '@/core/listenStatsActions'
import { useI18n } from '@/lang'
import { useFontSize } from '@/store/common/hook'
import { useTheme } from '@/store/theme/hook'
import { formatPlayTime2 } from '@/utils/common'
import { createStyle, toast } from '@/utils/tools'
import { getListenStatsForYear } from '@/utils/listenHistory'
import { exportListenHistoryCsv, exportListenHistoryJson, importListenHistory } from '@/utils/listenHistoryIO'
import { exportAnnualReportSvg } from '@/utils/listenReport'
import { getCoverPalette } from '@/utils/coverPalette'

type Action = 'json' | 'csv' | 'import' | 'report'

const joinPath = (dir: string, name: string) => `${dir.replace(/\/+$/, '')}/${name}`

export default memo(({ summary }: { summary: LX.ListenHistory.Summary | null }) => {
  const t = useI18n()
  const theme = useTheme()
  const fontSize = useFontSize()
  const year = new Date().getFullYear()
  const [annual, setAnnual] = useState<LX.ListenHistory.Summary | null>(null)
  const [chooseVisible, setChooseVisible] = useState(false)
  const chooseRef = useRef<ChoosePathType>(null)
  const actionRef = useRef<Action>('json')

  useEffect(() => {
    const load = () => {
      void getListenStatsForYear(year).then(setAnnual)
    }
    load()
    global.state_event.on('listenHistoryUpdated', load)
    return () => {
      global.state_event.off('listenHistoryUpdated', load)
    }
  }, [year])

  const showChooser = (action: Action) => {
    actionRef.current = action
    const options: ReadOptions = action == 'import'
      ? { title: t('listen_stats_import'), dirOnly: false, filter: ['json', 'csv'] }
      : { title: action == 'report' ? t('listen_stats_export_report') : t('listen_stats_export'), dirOnly: true }
    if (chooseVisible) {
      chooseRef.current?.show(options)
    } else {
      setChooseVisible(true)
      requestAnimationFrame(() => {
        chooseRef.current?.show(options)
      })
    }
  }

  const handlePath = (path: string) => {
    const action = actionRef.current
    if (action == 'import') {
      void importListenHistory(path).then(count => {
        toast(t('listen_stats_import_success', { count }))
      }).catch((err: unknown) => {
        toast(err instanceof Error ? err.message : t('listen_stats_import_fail'), 'long')
      })
      return
    }
    if (action == 'report') {
      if (!annual) return
      void exportAnnualReportSvg(joinPath(path, `lx_listen_report_${year}.svg`), year, annual, t('listen_stats_year_report', { year })).then(() => {
        toast(t('listen_stats_export_success'))
      }).catch(() => { toast(t('listen_stats_export_fail'), 'long') })
      return
    }
    const file = action == 'csv' ? `lx_listen_history_${year}.csv` : `lx_listen_history_${year}.json`
    const task = action == 'csv' ? exportListenHistoryCsv(joinPath(path, file)) : exportListenHistoryJson(joinPath(path, file))
    void task.then(count => {
      toast(t('listen_stats_export_success_count', { count }))
    }).catch(() => { toast(t('listen_stats_export_fail'), 'long') })
  }

  const palette = getCoverPalette(summary?.songs[0]?.name ?? 'LX Music')
  const peakHour = summary?.hourly.indexOf(Math.max(...(summary?.hourly ?? [0]))) ?? 0
  const topArtist = summary?.artists[0]?.name ?? '-'
  const topAlbum = summary?.albums[0]?.name ?? '-'
  const topSong = summary?.songs[0]
  const values = [
    { label: t('listen_stats_taste_artist'), value: topArtist },
    { label: t('listen_stats_taste_album'), value: topAlbum },
    { label: t('listen_stats_taste_song'), value: topSong ? `${topSong.name} · ${topSong.count}` : '-' },
    { label: t('listen_stats_taste_hour'), value: `${peakHour}:00` },
  ]

  return (
    <View style={styles.container}>
      <Text size={16 * fontSize} color={theme['c-primary-font']} style={styles.title}>{t('listen_stats_taste')}</Text>
      <View style={styles.values}>
        {values.map(item => (
          <View key={item.label} style={styles.valueItem}>
            <Text size={11 * fontSize} color={theme['c-font-label']}>{item.label}</Text>
            <Text size={13 * fontSize} numberOfLines={1}>{item.value}</Text>
          </View>
        ))}
      </View>

      <Text size={16 * fontSize} color={theme['c-primary-font']} style={styles.title}>{t('listen_stats_palette')}</Text>
      <View style={styles.palette}>
        {palette.map((color, index) => (
          <View key={index} style={[styles.paletteItem, { backgroundColor: color }]} />
        ))}
      </View>

      <Text size={16 * fontSize} color={theme['c-primary-font']} style={styles.title}>{t('listen_stats_year_report', { year })}</Text>
      <View style={[styles.report, { backgroundColor: theme['c-primary-light-700-alpha-500'] }]}>
        <Text size={14 * fontSize} color={theme['c-primary-font']}>{t('listen_stats_year_summary', {
          time: formatPlayTime2(annual?.overview.totalDuration ?? 0),
          count: annual?.overview.effectiveCount ?? 0,
        })}</Text>
        <Text size={11 * fontSize} color={theme['c-font-label']} style={styles.reportLine}>
          {t('listen_stats_year_top', { name: annual?.songs[0]?.name ?? '-' })}
        </Text>
      </View>

      <View style={styles.buttons}>
        {[
          { id: 'json' as const, label: t('listen_stats_export_json') },
          { id: 'csv' as const, label: t('listen_stats_export_csv') },
          { id: 'report' as const, label: t('listen_stats_export_report') },
          { id: 'import' as const, label: t('listen_stats_import') },
        ].map(item => (
          <Button key={item.id} style={[styles.button, { backgroundColor: theme['c-button-background'] }]} onPress={() => { showChooser(item.id) }}>
            <Text size={11 * fontSize} color={theme['c-button-font']}>{item.label}</Text>
          </Button>
        ))}
      </View>

      <View style={styles.buttons}>
        <Button style={[styles.button, { backgroundColor: theme['c-button-background'] }]} onPress={() => {
          void createAnnualPlaylist(year).then(count => { toast(count ? t('listen_stats_annual_created', { count }) : t('listen_stats_no_playable')) })
        }}>
          <Text size={11 * fontSize} color={theme['c-button-font']}>{t('listen_stats_annual_playlist')}</Text>
        </Button>
        <Button style={[styles.button, { backgroundColor: theme['c-button-background'] }]} onPress={() => {
          void playRadioSongs('radio').then(count => { if (count) toast(t('listen_stats_radio_started', { count })) })
        }}>
          <Text size={11 * fontSize} color={theme['c-button-font']}>{t('listen_stats_radio')}</Text>
        </Button>
        <Button style={[styles.button, { backgroundColor: theme['c-button-background'] }]} onPress={() => {
          void playRadioSongs('inertia').then(count => { if (count) toast(t('listen_stats_inertia_started', { count })) })
        }}>
          <Text size={11 * fontSize} color={theme['c-button-font']}>{t('listen_stats_inertia')}</Text>
        </Button>
      </View>

      {chooseVisible ? <ChoosePath ref={chooseRef} onConfirm={handlePath} /> : null}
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
  values: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  valueItem: {
    width: '50%',
    paddingTop: 4,
    paddingBottom: 4,
  },
  palette: {
    flexDirection: 'row',
    height: 32,
    borderRadius: 6,
    overflow: 'hidden',
  },
  paletteItem: {
    flex: 1,
  },
  report: {
    padding: 10,
    borderRadius: 6,
  },
  reportLine: {
    marginTop: 4,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
  },
  button: {
    paddingLeft: 8,
    paddingRight: 8,
    paddingTop: 4,
    paddingBottom: 4,
    borderRadius: 4,
    marginRight: 6,
    marginBottom: 4,
  },
})
