import { getBoardsList, getListDetailAll } from '@/core/leaderboard'

export const getBoardCard = async(limit = 15): Promise<LX.Ai.SongCard | null> => {
  const boards = await getBoardsList('kw')
  const board = boards[0]
  if (!board) return null
  const list = await getListDetailAll(board.id)
  if (!list.length) return null
  return {
    title: board.name,
    summary: global.i18n.t('ai__board_summary'),
    items: list.slice(0, limit).map(music => ({ music })),
  }
}
