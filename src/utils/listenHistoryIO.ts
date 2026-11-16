import { readFile, writeFile } from '@/utils/fs'
import { appendListenHistory, getListenHistory } from '@/utils/listenHistory'

const CSV_HEADER = ['id', 'source', 'name', 'singer', 'album', 'interval', 'playedAt', 'duration', 'completed', 'listId']

const escapeCsv = (value: string | number | null | undefined) => {
  const text = value == null ? '' : String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const parseCsvLine = (line: string): string[] => {
  const result: string[] = []
  let current = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const char = line[i]
    if (quoted) {
      if (char == '"' && line[i + 1] == '"') {
        current += '"'
        i++
      } else if (char == '"') {
        quoted = false
      } else {
        current += char
      }
    } else if (char == '"') {
      quoted = true
    } else if (char == ',') {
      result.push(current)
      current = ''
    } else {
      current += char
    }
  }
  result.push(current)
  return result
}

const toRecord = (row: Record<string, string>): LX.ListenHistory.Item | null => {
  const playedAt = Number(row.playedAt)
  const duration = Number(row.duration)
  if (!row.id || !row.source || !row.name || !Number.isFinite(playedAt) || !Number.isFinite(duration)) return null
  return {
    id: row.id,
    source: row.source,
    name: row.name,
    singer: row.singer ?? '',
    album: row.album ?? '',
    interval: row.interval ?? '',
    meta: {},
    playedAt,
    duration,
    completed: row.completed == '1' ? 1 : 0,
    listId: row.listId || null,
  }
}

export const exportListenHistoryJson = async(path: string): Promise<number> => {
  const records = await getListenHistory()
  await writeFile(path, JSON.stringify({
    type: 'lx_listen_history',
    version: 1,
    exportedAt: Date.now(),
    records,
  }, null, 2))
  return records.length
}

export const exportListenHistoryCsv = async(path: string): Promise<number> => {
  const records = await getListenHistory()
  const lines = [CSV_HEADER.join(',')]
  for (const item of records) {
    lines.push([
      item.id,
      item.source,
      item.name,
      item.singer,
      item.album,
      item.interval,
      item.playedAt,
      item.duration,
      item.completed,
      item.listId,
    ].map(escapeCsv).join(','))
  }
  await writeFile(path, lines.join('\n'))
  return records.length
}

export const importListenHistory = async(path: string): Promise<number> => {
  const content = await readFile(path)
  let records: LX.ListenHistory.Item[] = []
  if (path.toLowerCase().endsWith('.csv')) {
    const lines = content.split(/\r?\n/).filter(Boolean)
    if (!lines.length) return 0
    const header = parseCsvLine(lines[0])
    for (const line of lines.slice(1)) {
      const values = parseCsvLine(line)
      const row: Record<string, string> = {}
      for (let i = 0; i < header.length; i++) row[header[i]] = values[i] ?? ''
      const record = toRecord(row)
      if (record) records.push(record)
    }
  } else {
    const data = JSON.parse(content) as { records?: LX.ListenHistory.Item[] } | LX.ListenHistory.Item[]
    records = Array.isArray(data) ? data : (data.records ?? [])
    records = records.filter(item => item?.id && item.source && item.name && Number.isFinite(item.playedAt))
  }

  for (const item of records) {
    await appendListenHistory({
      ...item,
      meta: item.meta ?? {},
      singer: item.singer ?? '',
      album: item.album ?? '',
      interval: item.interval ?? '',
      completed: item.completed == 1 ? 1 : 0,
      listId: item.listId ?? null,
    })
  }
  return records.length
}
