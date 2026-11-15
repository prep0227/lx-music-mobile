import { storageDataPrefix } from '@/config/constant'
import { getData, removeData, saveData } from '@/plugins/storage'

const historyPrefix = storageDataPrefix.listenHistory
const monthsKey = storageDataPrefix.listenHistoryMonths

let writeQueue: Promise<void> = Promise.resolve()

const buildMonthKey = (timestamp: number) => {
  const date = new Date(timestamp)
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  return `${historyPrefix}${date.getFullYear()}-${month}`
}

export const getListenHistoryMonths = async(): Promise<string[]> => {
  return await getData<string[]>(monthsKey) ?? []
}

const append = async(item: LX.ListenHistory.Item) => {
  const monthKey = buildMonthKey(item.playedAt)
  const records = await getData<LX.ListenHistory.Item[]>(monthKey) ?? []
  records.push(item)
  await saveData(monthKey, records)

  const months = await getListenHistoryMonths()
  const month = monthKey.substring(historyPrefix.length)
  if (!months.includes(month)) {
    months.push(month)
    await saveData(monthsKey, months)
  }
}

export const appendListenHistory = async(item: LX.ListenHistory.Item): Promise<void> => {
  writeQueue = writeQueue.catch((err) => {
    console.warn('[listenHistory] write failed', err)
  }).then(async() => {
    await append(item)
  })
  await writeQueue
}

export const getListenHistory = async(month?: string): Promise<LX.ListenHistory.Item[]> => {
  const months = month == null ? await getListenHistoryMonths() : [month]
  const result: LX.ListenHistory.Item[] = []
  for (const m of months) {
    const group = await getData<LX.ListenHistory.Item[]>(historyPrefix + m)
    if (group) result.push(...group)
  }
  return result
}

export const getListenHistoryCount = async(): Promise<number> => {
  return (await getListenHistory()).length
}

export const clearListenHistory = async(): Promise<void> => {
  const months = await getListenHistoryMonths()
  for (const m of months) {
    await removeData(historyPrefix + m)
  }
  await removeData(monthsKey)
}
