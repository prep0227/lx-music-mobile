import type { Track as RNTrack } from 'react-native-track-player'

declare global {
  namespace LX {
    namespace Player {
      interface MusicInfo {
        id: string | null
        pic: string | null | undefined
        lrc: string | null
        tlrc: string | null
        rlrc: string | null
        lxlrc: string | null
        rawlrc: string | null
        // url: string | null
        name: string
        singer: string
        album: string
      }

      interface LyricInfo extends LX.Music.LyricInfo {
        rawlrcInfo: LX.Music.LyricInfo
      }

      type PlayMusic = LX.Music.MusicInfo | LX.Download.ListItem

      type PlayMusicInfo = Readonly<{
        /**
         * 当前播放歌曲的列表 id
         */
        musicInfo: PlayMusic
        /**
          * 当前播放歌曲的列表 id
          */
        listId: string
        /**
          * 是否属于 “稍后播放”
          */
        isTempPlay: boolean
      }>

      interface PlayInfo {
        /**
         * 当前正在播放歌曲 index
         */
        playIndex: number
        /**
        * 播放器的播放列表 id
        */
        playerListId: string | null
        /**
        * 播放器播放歌曲 index
        */
        playerPlayIndex: number
      }

      interface TempPlayListItem {
        /**
         * 播放列表id
         */
        listId: string | null
        /**
         * 歌曲信息
         */
        musicInfo: PlayMusic
        /**
         * 是否添加到列表顶部
         */
        isTop?: boolean
      }

      interface SavedPlayInfo {
        time: number
        maxTime: number
        listId: string
        index: number
      }

      interface Track extends RNTrack {
        musicId: string
        // original: PlayMusic
        // quality: LX.Quality
      }

    }

    namespace ListenHistory {
      type Range = 'week' | 'month' | 'year' | 'all'

      interface Overview {
        totalDuration: number
        effectiveCount: number
        dailyAverageDuration: number
        topSinger: string
      }

      interface Song {
        id: string
        source: string
        name: string
        singer: string
        count: number
        duration: number
        firstPlayedAt: number
        ratio: number
      }

      interface NamedStat {
        name: string
        count: number
        duration: number
        ratio: number
      }

      interface DailyStat {
        date: string
        count: number
        duration: number
      }

      interface Insights {
        completionRate: number
        repeatRate: number
        explorationRate: number
        skipRate: number
        streakDays: number
        firstRecordAt: number | null
      }

      interface Journey {
        key: string
        name: string
        singer: string
        count: number
        duration: number
        firstPlayedAt: number
        records: Array<{
          playedAt: number
          duration: number
          completed: 0 | 1
        }>
      }

      interface Summary {
        overview: Overview
        songs: Song[]
        artists: NamedStat[]
        albums: NamedStat[]
        hourly: number[]
        daily: DailyStat[]
        insights: Insights
      }

      interface Item {
        id: string
        source: string
        name: string
        singer: string
        album: string
        interval: string
        meta: {
          picUrl?: string
        }
        playedAt: number
        duration: number
        completed: 0 | 1
        listId: string | null
      }
    }
  }
}
