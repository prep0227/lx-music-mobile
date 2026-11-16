import { formatPlayTime2 } from '@/utils/common'
import { writeFile } from '@/utils/fs'

const escapeXml = (text: string) => text
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')

export const buildAnnualReportSvg = (year: number, stats: LX.ListenHistory.Summary, title: string) => {
  const topSongs = stats.songs.slice(0, 5)
  const songLines = topSongs.map((song, index) => {
    const y = 360 + index * 36
    return `<text x="64" y="${y}" fill="#d9f5e5" font-size="18">${index + 1}. ${escapeXml(song.name)} · ${escapeXml(song.singer)}</text>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <rect width="800" height="600" fill="#0f1f18"/>
  <rect x="24" y="24" width="752" height="552" rx="18" fill="#17352a" stroke="#2f6b50"/>
  <text x="64" y="88" fill="#7fe0b0" font-size="20" font-family="sans-serif">${escapeXml(title)}</text>
  <text x="64" y="140" fill="#ffffff" font-size="36" font-family="sans-serif">${year}</text>
  <text x="64" y="210" fill="#a9d9c3" font-size="16">总时长</text>
  <text x="64" y="240" fill="#ffffff" font-size="26">${formatPlayTime2(stats.overview.totalDuration)}</text>
  <text x="280" y="210" fill="#a9d9c3" font-size="16">有效播放</text>
  <text x="280" y="240" fill="#ffffff" font-size="26">${stats.overview.effectiveCount}</text>
  <text x="480" y="210" fill="#a9d9c3" font-size="16">连续天数</text>
  <text x="480" y="240" fill="#ffffff" font-size="26">${stats.insights.streakDays}</text>
  <text x="64" y="310" fill="#7fe0b0" font-size="18">年度 Top 5</text>
  ${songLines}
  <text x="64" y="552" fill="#6f9d86" font-size="12">LX Music · 本地听歌档案</text>
</svg>`
}

export const exportAnnualReportSvg = async(path: string, year: number, stats: LX.ListenHistory.Summary, title: string) => {
  await writeFile(path, buildAnnualReportSvg(year, stats, title))
}
