import { memo } from 'react'
import { View } from 'react-native'
import { updateSetting } from '@/core/common'
import { useI18n } from '@/lang'
import { useSettingValue } from '@/store/setting/hook'
import { createStyle } from '@/utils/tools'

import CheckBoxItem from '../../components/CheckBoxItem'

export default memo(() => {
  const t = useI18n()
  const value = useSettingValue('player.isHideListenStatsAchievements')

  return (
    <View style={styles.content}>
      <CheckBoxItem
        check={value}
        label={t('setting_player_hide_listen_stats_achievements')}
        onChange={checked => { updateSetting({ 'player.isHideListenStatsAchievements': checked }) }}
      />
    </View>
  )
})

const styles = createStyle({
  content: {
    marginTop: 5,
  },
})
