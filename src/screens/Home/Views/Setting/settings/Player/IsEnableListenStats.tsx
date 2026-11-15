import { memo } from 'react'
import { View } from 'react-native'
import { updateSetting } from '@/core/common'
import { useI18n } from '@/lang'
import { createStyle } from '@/utils/tools'
import { useSettingValue } from '@/store/setting/hook'

import CheckBoxItem from '../../components/CheckBoxItem'

export default memo(() => {
  const t = useI18n()
  const isEnableListenStats = useSettingValue('player.isEnableListenStats')
  const setEnableListenStats = (value: boolean) => {
    updateSetting({ 'player.isEnableListenStats': value })
  }

  return (
    <View style={styles.content}>
      <CheckBoxItem check={isEnableListenStats} label={t('setting_player_enable_listen_stats')} onChange={setEnableListenStats} />
    </View>
  )
})

const styles = createStyle({
  content: {
    marginTop: 5,
  },
})
