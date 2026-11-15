import { memo, useEffect, useState } from 'react'
import { View } from 'react-native'
import Text from '@/components/common/Text'
import { clearAllListenHistory, getListenHistoryItemCount } from '@/core/listenHistory'
import { useI18n } from '@/lang'
import { useTheme } from '@/store/theme/hook'
import { confirmDialog, createStyle } from '@/utils/tools'

import Button from '../../components/Button'

export default memo(() => {
  const t = useI18n()
  const theme = useTheme()
  const [count, setCount] = useState(0)

  useEffect(() => {
    void getListenHistoryItemCount().then(records => {
      setCount(records)
    })
  }, [])

  const handleClear = async() => {
    const confirm = await confirmDialog({
      message: t('setting_player_clear_listen_history_tip', { count }),
    })
    if (!confirm) return
    await clearAllListenHistory()
    setCount(await getListenHistoryItemCount())
  }

  return (
    <View style={styles.content}>
      <Text size={12} color={theme['c-font-label']}>{t('setting_player_listen_history_count', { count })}</Text>
      <View style={styles.buttonRow}>
        <Button onPress={() => { void handleClear() }}>{t('setting_player_clear_listen_history')}</Button>
      </View>
    </View>
  )
})

const styles = createStyle({
  content: {
    paddingLeft: 25,
    marginTop: 10,
    marginBottom: 5,
  },
  buttonRow: {
    marginTop: 8,
  },
})
