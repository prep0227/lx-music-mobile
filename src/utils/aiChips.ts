export interface ChipItem {
  id: string
  label: string
  queries: string[]
}

export interface ChipGroup {
  id: string
  label: string
  items: ChipItem[]
}

export const chipGroups: ChipGroup[] = [
  {
    id: 'scene',
    label: 'ai__chip_scene',
    items: [
      { id: 'night', label: 'ai__scene_night', queries: ['深夜 安静', '抒情 慢歌'] },
      { id: 'commute', label: 'ai__scene_commute', queries: ['通勤 轻快 流行'] },
      { id: 'focus', label: 'ai__scene_focus', queries: ['纯音乐 专注', '钢琴 轻音乐'] },
      { id: 'workout', label: 'ai__scene_workout', queries: ['运动 节奏感', '电子 燃'] },
      { id: 'sleep', label: 'ai__scene_sleep', queries: ['助眠 舒缓', '轻音乐 睡前'] },
    ],
  },
  {
    id: 'mood',
    label: 'ai__chip_mood',
    items: [
      { id: 'heal', label: 'ai__mood_heal', queries: ['治愈 温暖', '民谣 木吉他'] },
      { id: 'sad', label: 'ai__mood_sad', queries: ['伤感 抒情'] },
      { id: 'hype', label: 'ai__mood_hype', queries: ['热血 摇滚'] },
      { id: 'calm', label: 'ai__mood_calm', queries: ['平静 民谣'] },
      { id: 'romance', label: 'ai__mood_romance', queries: ['浪漫 情歌'] },
    ],
  },
  {
    id: 'tempo',
    label: 'ai__chip_tempo',
    items: [
      { id: 'slow', label: 'ai__tempo_slow', queries: ['慢歌 抒情'] },
      { id: 'mid', label: 'ai__tempo_mid', queries: ['中速 流行'] },
      { id: 'fast', label: 'ai__tempo_fast', queries: ['快歌 节奏感'] },
    ],
  },
]

const MAX_QUERIES = 6

export const collectChipQueries = (ids: string[]): string[] => {
  const result: string[] = []
  const seen = new Set<string>()
  for (const group of chipGroups) {
    for (const item of group.items) {
      if (!ids.includes(item.id)) continue
      for (const query of item.queries) {
        if (seen.has(query)) continue
        seen.add(query)
        result.push(query)
      }
    }
  }
  return result.slice(0, MAX_QUERIES)
}

export const collectChipNames = (ids: string[], t: (key: string) => string): string[] => {
  const names: string[] = []
  for (const group of chipGroups) {
    for (const item of group.items) {
      if (ids.includes(item.id)) names.push(t(item.label))
    }
  }
  return names
}
