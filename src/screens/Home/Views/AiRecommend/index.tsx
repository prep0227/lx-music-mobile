import { memo, useRef, useState } from 'react'
import { ScrollView, TouchableOpacity, View } from 'react-native'
import Text from '@/components/common/Text'
import Input from '@/components/common/Input'
import Button from '@/components/common/Button'
import { useFontSize } from '@/store/common/hook'
import { useTheme } from '@/store/theme/hook'
import { useI18n } from '@/lang'
import { collectAiSong, enqueueAiCard, playAiCard, saveAiCardAsList } from '@/core/aiRecommendActions'
import { chipGroups, collectChipNames, collectChipQueries } from '@/utils/aiChips'
import { nameKey } from '@/utils/aiScore'
import { pickSongs, recommend } from '@/utils/aiRecommend'
import { getBoardCard } from '@/core/aiBoard'
import { createStyle, toast } from '@/utils/tools'

const LIMITS = [10, 15, 20]

/** 微调方向并入原始需求的说法（与桌面端 ai-chat.md 保持一致） */
const ADJUST_SUFFIX: Record<string, string> = {
  slow: '，再慢一些，节奏更舒缓',
  fast: '，节奏更快更有活力',
  instrumental: '，尽量用纯音乐或器乐作品',
}

export default memo(() => {
  const t = useI18n()
  const theme = useTheme()
  const fontSize = useFontSize()
  const [text, setText] = useState('')
  const [chips, setChips] = useState<string[]>([])
  const [limit, setLimit] = useState(15)
  const [stage, setStage] = useState<'idle' | 'intent' | 'search' | 'pick'>('idle')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [card, setCard] = useState<LX.Ai.SongCard | null>(null)
  const [intent, setIntent] = useState<LX.Ai.Intent | null>(null)
  const [candidates, setCandidates] = useState<LX.Ai.Candidate[]>([])
  const [blocked, setBlocked] = useState<string[]>([])
  const [batch, setBatch] = useState(0)
  const [meta, setMeta] = useState({ elapsed: 0, candidateCount: 0 })
  // 微调需要在原始需求上重新解析意图，不能只在旧 queries 上追加关键词：
  // 旧 seeds 带固定加分，会一直占住前排，微调看起来没有效果。
  const lastDemand = useRef('')
  const lastChipQueries = useRef<string[]>([])
  const lastChipTitle = useRef('')

  const toggleChip = (id: string) => {
    setChips(prev => prev.includes(id) ? prev.filter(item => item != id) : [...prev, id])
  }

  const handleGenerate = async() => {
    if (busy) return
    const chipQueries = collectChipQueries(chips)
    const chipNames = collectChipNames(chips, key => t(key as never))
    if (!text.trim() && !chipQueries.length) {
      setError(t('ai__empty_input'))
      return
    }
    setBusy(true)
    setError('')
    setCard(null)
    setCandidates([])
    setBatch(0)
    const demand = text.trim() || chipNames.join(' / ')
    lastDemand.current = demand
    lastChipQueries.current = chipQueries
    lastChipTitle.current = chipNames.join(' / ')
    try {
      const { result, candidates: list } = await recommend(text, chipQueries, chipNames.join(' / '), {
        limit,
        blocked,
        onStage: setStage,
      })
      setCard(result.card)
      setIntent(result.intent)
      setCandidates(list)
      setMeta({ elapsed: result.elapsed.total, candidateCount: result.candidateCount })
      if (!result.card.items.length) setError(t('ai__empty_result'))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
      setStage('idle')
    }
  }

  const handleNext = async() => {
    if (!intent || !candidates.length || busy) return
    setBusy(true)
    try {
      const offset = ((batch + 1) * limit) % Math.max(candidates.length, 1)
      const next = await pickSongs(intent, candidates, offset)
      setCard(next)
      setBatch(batch + 1)
      if (!next.items.length) setError(t('ai__empty_result'))
    } finally {
      setBusy(false)
    }
  }

  const handleBoard = async() => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const board = await getBoardCard(limit)
      if (!board) {
        setError(t('ai__empty_result'))
        return
      }
      setCard(board)
      setIntent(null)
      setCandidates([])
      setMeta({ elapsed: 0, candidateCount: board.items.length })
      setBatch(0)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleTune = async(mode: string) => {
    if (busy || !card) return
    const suffix = ADJUST_SUFFIX[mode]
    if (!suffix) return
    setBusy(true)
    setError('')
    // 把方向词并进原始需求重新解析意图，让模型给出符合新方向的参照曲目；
    // 保留一次微调结果作为新的原始需求，支持连续微调。
    const demand = `${lastDemand.current}${suffix}`
    lastDemand.current = demand
    try {
      const { result, candidates: list } = await recommend(demand, lastChipQueries.current, lastChipTitle.current, {
        limit,
        blocked,
        onStage: setStage,
      })
      setCard(result.card)
      setIntent(result.intent)
      setCandidates(list)
      setMeta({ elapsed: result.elapsed.total, candidateCount: result.candidateCount })
      setBatch(0)
      if (!result.card.items.length) setError(t('ai__empty_result'))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
      setStage('idle')
    }
  }

  const handleDislike = (index: number) => {
    if (!card) return
    const item = card.items[index]
    setBlocked(prev => [...prev, nameKey(item.music.name)])
    setCard({ ...card, items: card.items.filter((_, i) => i != index) })
  }

  const stageText = stage == 'idle'
    ? ''
    : t(stage == 'intent' ? 'ai__stage_intent' : stage == 'search' ? 'ai__stage_search' : 'ai__stage_pick')
  const actions = [
    { id: 'play', label: t('ai__play_all'), onPress: () => { if (card) void playAiCard(card, 0) } },
    { id: 'enqueue', label: t('ai__enqueue'), onPress: () => { if (card) { enqueueAiCard(card); toast(t('ai__enqueued')) } } },
    { id: 'save', label: t('ai__save_list'), onPress: () => { if (card) void saveAiCardAsList(card).then(name => { if (name) toast(t('ai__saved', { name })) }) } },
    { id: 'next', label: t('ai__next_batch'), onPress: () => { void handleNext() } },
  ]

  return (
    <ScrollView style={[styles.container, { backgroundColor: theme['c-content-background'] }]} contentContainerStyle={styles.content}>
      <Text size={18 * fontSize} color={theme['c-primary-font']}>{t('ai__title')}</Text>
      <Text size={12 * fontSize} color={theme['c-font-label']} style={styles.subtitle}>{t('ai__subtitle')}</Text>
      <View style={styles.inputRow}>
        <Input
          value={text}
          onChangeText={setText}
          placeholder={t('ai__input_placeholder')}
          placeholderTextColor={theme['c-font-label']}
          style={{ ...styles.input, backgroundColor: theme['c-primary-input-background'] }}
          onSubmitEditing={() => { void handleGenerate() }}
        />
        <Button style={[styles.generate, { backgroundColor: theme['c-primary'] }]} disabled={busy} onPress={() => { void handleGenerate() }}>
          <Text size={13 * fontSize} color={theme['c-content-background']}>{busy ? t('ai__generating') : t('ai__generate')}</Text>
        </Button>
      </View>

      {chipGroups.map(group => (
        <View key={group.id} style={styles.chipGroup}>
          <Text size={11 * fontSize} color={theme['c-font-label']}>{t(group.label as never)}</Text>
          <View style={styles.chips}>
            {group.items.map(item => {
              const active = chips.includes(item.id)
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.chip, { backgroundColor: active ? theme['c-primary'] : theme['c-primary-light-700-alpha-500'] }]}
                  onPress={() => { toggleChip(item.id) }}
                >
                  <Text size={11 * fontSize} color={active ? theme['c-content-background'] : theme['c-font']}>{t(item.label as never)}</Text>
                </TouchableOpacity>
              )
            })}
          </View>
        </View>
      ))}

      <View style={styles.limitRow}>
        <Text size={11 * fontSize} color={theme['c-font-label']}>{t('ai__limit')}</Text>
        {LIMITS.map(value => (
          <TouchableOpacity
            key={value}
            style={[styles.limit, { backgroundColor: limit == value ? theme['c-primary'] : theme['c-primary-light-700-alpha-500'] }]}
            onPress={() => { setLimit(value) }}
          >
            <Text size={11 * fontSize} color={limit == value ? theme['c-content-background'] : theme['c-font']}>{value}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.boardRow}>
        <Button style={[styles.boardButton, { backgroundColor: theme['c-button-background'] }]} disabled={busy} onPress={() => { void handleBoard() }}>
          <Text size={11 * fontSize} color={theme['c-button-font']}>{t('ai__board')}</Text>
        </Button>
      </View>
      {stageText ? <Text size={12 * fontSize} color={theme['c-primary-font']} style={styles.stage}>{stageText}</Text> : null}
      {error ? (
        <TouchableOpacity style={[styles.error, { backgroundColor: theme['c-primary-light-700-alpha-500'] }]} onPress={() => { setError('') }}>
          <Text size={12 * fontSize} color={theme['c-font']}>{error}</Text>
        </TouchableOpacity>
      ) : null}

      {card && (
        <View style={[styles.card, { backgroundColor: theme['c-primary-light-700-alpha-500'] }]}>
          <Text size={16 * fontSize} color={theme['c-primary-font']}>{card.title}</Text>
          {card.summary ? <Text size={12 * fontSize} color={theme['c-font-label']} style={styles.summary}>{card.summary}</Text> : null}
          <Text size={10 * fontSize} color={theme['c-font-label']}>
            {t('ai__meta', { seconds: (meta.elapsed / 1000).toFixed(1), count: meta.candidateCount })}
          </Text>
          {intent ? <View style={styles.tuneRow}>
            <Text size={11 * fontSize} color={theme['c-font-label']}>{t('ai__tune')}</Text>
            {[
              { id: 'slow', label: t('ai__tune_slow') },
              { id: 'fast', label: t('ai__tune_fast') },
              { id: 'instrumental', label: t('ai__tune_instrumental') },
            ].map(item => (
              <TouchableOpacity
                key={item.id}
                style={[styles.tuneButton, { backgroundColor: theme['c-primary-light-700-alpha-500'] }]}
                disabled={busy}
                onPress={() => { void handleTune(item.id) }}
              >
                <Text size={11 * fontSize} color={theme['c-font']}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View> : null}
          <View style={styles.actions}>
            {actions.map(action => (
              <Button key={action.id} style={[styles.action, { backgroundColor: theme['c-button-background'] }]} disabled={busy || !card.items.length} onPress={action.onPress}>
                <Text size={11 * fontSize} color={theme['c-button-font']}>{action.label}</Text>
              </Button>
            ))}
          </View>
          {card.items.map((item, index) => (
            <View key={`${item.music.id}_${index}`} style={styles.songRow}>
              <TouchableOpacity style={styles.songMain} onPress={() => { void playAiCard(card, index) }}>
                <Text size={13 * fontSize} numberOfLines={1}>{`${index + 1}. ${item.music.name}`}</Text>
                <Text size={11 * fontSize} color={theme['c-font-label']} numberOfLines={1}>
                  {item.music.singer}{item.music.interval ? ` · ${item.music.interval}` : ''}
                </Text>
                {item.reason ? <Text size={11 * fontSize} color={theme['c-font-label']} style={styles.reason}>{item.reason}</Text> : null}
              </TouchableOpacity>
              <TouchableOpacity style={styles.songAction} onPress={() => { void collectAiSong(item).then(() => { toast(t('ai__collected')) }) }}>
                <Text size={12 * fontSize} color={theme['c-primary-font']}>＋</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.songAction} onPress={() => { handleDislike(index) }}>
                <Text size={12 * fontSize} color={theme['c-font-label']}>×</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      {!card && !busy && !error ? <Text size={13 * fontSize} color={theme['c-font-label']} style={styles.empty}>{t('ai__empty')}</Text> : null}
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
  subtitle: {
    marginTop: 4,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
  },
  input: {
    flex: 1,
    borderRadius: 4,
    paddingLeft: 8,
    paddingRight: 8,
    height: 36,
  },
  generate: {
    marginLeft: 8,
    height: 36,
    paddingLeft: 12,
    paddingRight: 12,
    borderRadius: 4,
    justifyContent: 'center',
  },
  chipGroup: {
    marginTop: 10,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 5,
  },
  chip: {
    paddingLeft: 10,
    paddingRight: 10,
    paddingTop: 5,
    paddingBottom: 5,
    borderRadius: 12,
    marginRight: 6,
    marginBottom: 6,
  },
  limitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  limit: {
    paddingLeft: 10,
    paddingRight: 10,
    paddingTop: 4,
    paddingBottom: 4,
    borderRadius: 10,
    marginLeft: 6,
  },
  boardRow: {
    flexDirection: 'row',
    marginTop: 8,
  },
  boardButton: {
    paddingLeft: 8,
    paddingRight: 8,
    paddingTop: 4,
    paddingBottom: 4,
    borderRadius: 4,
  },
  stage: {
    marginTop: 10,
  },
  error: {
    marginTop: 10,
    padding: 8,
    borderRadius: 4,
  },
  card: {
    marginTop: 14,
    padding: 12,
    borderRadius: 8,
  },
  summary: {
    marginTop: 3,
  },
  tuneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  tuneButton: {
    paddingLeft: 8,
    paddingRight: 8,
    paddingTop: 3,
    paddingBottom: 3,
    borderRadius: 10,
    marginLeft: 6,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
  },
  action: {
    paddingLeft: 8,
    paddingRight: 8,
    paddingTop: 4,
    paddingBottom: 4,
    borderRadius: 4,
    marginRight: 6,
    marginBottom: 4,
  },
  songRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  songMain: {
    flex: 1,
  },
  reason: {
    marginTop: 2,
  },
  songAction: {
    paddingLeft: 10,
    paddingRight: 4,
    paddingTop: 5,
    paddingBottom: 5,
  },
  empty: {
    marginTop: 40,
    textAlign: 'center',
  },
})
