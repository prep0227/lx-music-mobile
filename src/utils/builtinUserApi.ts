import pako from 'pako'
import { Buffer } from 'buffer'
import { builtinUserApis } from '@/assets/builtinUserApis'
import { storageDataPrefix } from '@/config/constant'
import { getData, removeDataMultiple, saveDataMultiple } from '@/plugins/storage'

const userApiPrefix = storageDataPrefix.userApi
const builtinVersionKey = '@builtin_user_apis_version'
// 每次内置音源清单变更时递增，触发重新安装与旧内置源清理
const BUILTIN_VERSION = 2
const BUILTIN_ID_PREFIX = 'builtin_'

/**
 * 将内置音源安装到存储。幂等：版本一致且内置源齐全时直接跳过。
 * 版本变化时先移除旧的内置源（含脚本），再写入当前清单；
 * 用户自建源（非 builtin_ 前缀）与其设置不受影响。
 */
export const installBuiltinUserApis = async(): Promise<void> => {
  try {
    const installedVersion = await getData<number>(builtinVersionKey)
    let list = await getData<LX.UserApi.UserApiInfo[]>(userApiPrefix) ?? []
    const builtinIds = new Set(builtinUserApis.map(api => api.id))
    const needsRefresh = installedVersion !== BUILTIN_VERSION
    const existingIds = new Set(list.map(item => item.id))
    const missing = builtinUserApis.filter(api => !existingIds.has(api.id))

    if (!needsRefresh && missing.length === 0) return

    const removes: string[] = []
    if (needsRefresh) {
      // 移除所有旧内置源：不在当前清单里的，以及需要重建的
      list = list.filter(item => {
        if (!item.id.startsWith(BUILTIN_ID_PREFIX)) return true
        removes.push(`${userApiPrefix}${item.id}`)
        return false
      })
    } else {
      // 版本一致但个别内置源缺失时，仅清理该源的残留脚本 key
      for (const id of existingIds) {
        if (id.startsWith(BUILTIN_ID_PREFIX) && !builtinIds.has(id)) {
          removes.push(`${userApiPrefix}${id}`)
        }
      }
      list = list.filter(item => !(item.id.startsWith(BUILTIN_ID_PREFIX) && !builtinIds.has(item.id)))
    }
    if (removes.length) await removeDataMultiple(removes)

    const writes: Array<[string, string | number | LX.UserApi.UserApiInfo[]]> = []
    for (const api of builtinUserApis) {
      let script: string
      try {
        const bytes = Buffer.from(api.script, 'base64')
        script = pako.inflate(bytes, { to: 'string' }) as string
      } catch (err) {
        console.error('[builtinUserApi] decompress failed:', api.name, err)
        continue
      }
      if (!script || !script.includes('@name')) {
        console.error('[builtinUserApi] invalid script:', api.name)
        continue
      }
      const info: LX.UserApi.UserApiInfo = {
        id: api.id,
        name: api.name,
        description: api.description,
        author: api.author,
        homepage: api.homepage,
        version: api.version,
        allowShowUpdateAlert: api.allowShowUpdateAlert,
      }
      list.push(info)
      writes.push([`${userApiPrefix}${api.id}`, script])
    }

    writes.push([userApiPrefix, list])
    writes.push([builtinVersionKey, BUILTIN_VERSION])
    await saveDataMultiple(writes)
    console.log(`[builtinUserApi] installed ${builtinUserApis.length} builtin source(s), removed ${removes.length}, total ${list.length}`)
  } catch (err) {
    console.error('[builtinUserApi] install failed:', err)
  }
}
