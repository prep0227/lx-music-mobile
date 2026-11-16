// import './app_setting'

declare namespace LX {
  type OnlineSource = 'kw' | 'kg' | 'tx' | 'wy' | 'mg'
  type Source = OnlineSource | 'local'
  type Quality = '128k' | '320k' | 'flac' | 'flac24bit' | '192k' | 'ape' | 'wav'
  type QualityList = Partial<Record<LX.Source, LX.Quality[]>>

  type ShareType = 'system' | 'clipboard'

  type UpdateStatus = 'downloaded' | 'downloading' | 'error' | 'checking' | 'idle'
  interface VersionInfo {
    version: string
    desc: string
  }

  namespace Ai {
    interface ChatMessage {
      role: 'system' | 'user' | 'assistant'
      content: string
    }

    interface ChatOptions {
      json?: boolean
      temperature?: number
      maxTokens?: number
    }

    interface ChatResult {
      content: string
      usage?: {
        prompt_tokens?: number
        completion_tokens?: number
        total_tokens?: number
      }
    }

    interface Intent {
      title: string
      queries: string[]
      exclude: string[]
      limit: number
      summary: string
      seeds: Array<{ name: string, singer: string }>
    }

    interface Candidate {
      music: LX.Music.MusicInfoOnline
      score: number
    }

    interface SongCardItem {
      music: LX.Music.MusicInfo
      reason?: string
    }

    interface SongCard {
      title: string
      summary: string
      items: SongCardItem[]
    }

    interface Recommendation {
      card: SongCard
      intent: Intent
      elapsed: {
        intent: number
        search: number
        pick: number
        total: number
      }
      candidateCount: number
    }

    interface TestResult {
      ok: boolean
      message?: string
      elapsed?: number
    }
  }
}
