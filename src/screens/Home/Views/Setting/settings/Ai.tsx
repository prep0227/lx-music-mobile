import { memo, useState } from 'react'
import { View } from 'react-native'
import Text from '@/components/common/Text'
import { updateSetting } from '@/core/common'
import { useI18n } from '@/lang'
import { useSettingValue } from '@/store/setting/hook'
import { createStyle, toast } from '@/utils/tools'
import { testAiConnection } from '@/utils/aiChat'

import Section from '../components/Section'
import InputItem from '../components/InputItem'
import CheckBoxItem from '../components/CheckBoxItem'
import Button from '../components/Button'

export default memo(() => {
  const t = useI18n()
  const baseUrl = useSettingValue('ai.apiBaseUrl')
  const apiKey = useSettingValue('ai.apiKey')
  const model = useSettingValue('ai.model')
  const enableThinking = useSettingValue('ai.enableThinking')
  const [testing, setTesting] = useState(false)

  const handleTest = async() => {
    if (testing) return
    setTesting(true)
    const result = await testAiConnection()
    setTesting(false)
    if (result.ok) {
      toast(t('setting_ai_test_ok', { seconds: ((result.elapsed ?? 0) / 1000).toFixed(1) }))
    } else {
      toast(`${t('setting_ai_test_fail')}: ${result.message ?? ''}`, 'long')
    }
  }

  return (
    <Section title={t('setting_ai')}>
      <InputItem
        value={baseUrl}
        label={t('setting_ai_api_base_url')}
        onChanged={(value, callback) => {
          callback(value)
          updateSetting({ 'ai.apiBaseUrl': value })
        }}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="https://api.deepseek.com"
      />
      <InputItem
        value={apiKey}
        label={t('setting_ai_api_key')}
        onChanged={(value, callback) => {
          callback(value)
          updateSetting({ 'ai.apiKey': value })
        }}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        placeholder="sk-..."
      />
      <InputItem
        value={model}
        label={t('setting_ai_model')}
        onChanged={(value, callback) => {
          callback(value)
          updateSetting({ 'ai.model': value })
        }}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="deepseek-flash"
      />
      <CheckBoxItem
        check={enableThinking}
        label={t('setting_ai_enable_thinking')}
        onChange={value => { updateSetting({ 'ai.enableThinking': value }) }}
      />
      <View style={styles.testRow}>
        <Button disabled={testing} onPress={() => { void handleTest() }}>
          {testing ? t('setting_ai_testing') : t('setting_ai_test')}
        </Button>
        <Text size={11} style={styles.tip}>{t('setting_ai_privacy_tip')}</Text>
      </View>
    </Section>
  )
})

const styles = createStyle({
  testRow: {
    paddingLeft: 25,
    marginTop: 8,
  },
  tip: {
    marginTop: 8,
  },
})
