# 内置音源（Builtin User APIs）

本目录包含移动端 APK 内置自定义音源的生成与验证工具。

## 工作原理

- `src/assets/builtinUserApis.ts`：内置音源数据（由 `generate.py` 生成，**勿手动编辑**）。每个音源的脚本以 gzip(zlib) 压缩后的 base64 存储。
- `src/utils/builtinUserApi.ts`：应用启动时（`initUserApi`）调用，用 `pako` 解压脚本并写入 AsyncStorage。带版本号 `@builtin_user_apis_version`，版本变化时清理旧内置源并重装；用户自建源不受影响。
- 内置音源 id 前缀为 `builtin_`，用于区分用户自建源。

## 文件

| 文件 | 用途 |
| --- | --- |
| `generate.py` | 从桌面端 `user_api.json` 提取指定音源，生成 `builtinUserApis.ts` |
| `verify.mjs` | 在 Node 中复刻 LX Music 的 QuickJS 沙箱（`user-api-preload.js`），真实执行每个音源脚本，观察 `init` 结果与初始化网络请求 |

## 更新音源的标准流程

1. **准备源数据**：桌面端 LX Music 的自定义音源位于
   `%APPDATA%\lx-music-desktop\LxDatas\user_api.json`（脚本为 `gz_` + base64(zlib)）。

2. **验证可用性**（关键步骤，勿跳过）：
   ```bash
   # 1) 解压全部脚本到临时目录（默认系统临时目录/lx_scripts_test）
   python tools/builtin-sources/extract.py
   # 2) 在沙箱中真实执行所有音源，记录 init 结果与网络请求
   node tools/builtin-sources/verify.mjs
   # 只测指定序号 / 指定目录：
   node tools/builtin-sources/verify.mjs 0,1,17,18 --dir /path/to/scripts
   ```
   `verify.mjs` 会输出每个音源的 `init=ok|error|timeout` 与初始化请求 URL。
   判定标准：
   - `init` 必须为 `ok`；
   - 若初始化依赖某个业务域名，用 `nslookup <域名> 8.8.8.8` 与 `nslookup <域名> 223.5.5.5` 交叉验证域名必须可解析，且 `curl` 能连通；
   - 域名过期（Non-existent domain）、脚本报 `window is not defined` / 名字校验错误等，一律视为失效。

3. **更新白名单**：把验证通过的音源在 `user_api.json` 中的序号写入 `generate.py` 的 `VERIFIED_GOOD_IDS`。

4. **重新生成并构建**：
   ```bash
   python tools/builtin-sources/generate.py
   npm run lint
   cd android && ./gradlew assembleRelease
   ```
   注意：若内置清单变更，需递增 `src/utils/builtinUserApi.ts` 中的 `BUILTIN_VERSION`，否则已安装用户不会刷新。

## 2026-11-20 验证结果

对桌面端全部 22 个音源执行沙箱测试 + 多 DNS 交叉验证，结论如下。

### 保留（9 个，init=ok 且依赖域名有效）

| 音源 | 版本 | 依赖 |
| --- | --- | --- |
| monster🐱‍🐉 | v1.5.5 | 各官方平台 + khkj.xyz（解析正常） |
| 示例音源 | 0.0.1 | 无外部依赖 |
| 肥猫不肥 | - | music.xn--z7x900a.live（解析正常） |
| 小熊猫音源 | v1.1.2 | api.leobba.cn（解析正常） |
| 野草🌾 | v1 | registry.npmjs.org / npmmirror.com |
| 野花🌷 | v1 | registry.npmjs.org / npmmirror.com |
| 至尊源 | v0.8.4_beta5 | 无外部依赖 |
| 梓澄公益音源二代 | 1.2.3.4.5 | 无外部依赖 |
| Free listen | v1.1.2 | raw.githubusercontent.com |

### 剔除（13 个）

| 音源 | 版本 | 失效原因 |
| --- | --- | --- |
| 野花🌷 | v1.0.0 | `flower.tempmusics.tk` 域名不存在，init 超时 |
| 野草🌾 | v1.0.0 | `grass.tempmusics.tk` 域名不存在，init 超时 |
| ikun公益音源 | v103 / 1.1.3 | `ikunshare.com` 域名不存在 |
| ikun公益音源 | v501 | `110.42.57.14` 不通 |
| 六音音源 | v1.0.7 (×2) | `window is not defined`；`sixyin.com` 域名不存在 |
| 六音音源 | v1.1.0 / v1.2.0 / v1.2.1 | init 失败；`sixyin.com` 域名不存在 |
| Huibq_lxmusic源 | v1.2.0 | `render.niuma666bet.buzz` 连接失败 |
| 聚合API接口 (by lerd) | v2.0.0 | 初始化校验失败 |
| 無名 | v0.0.3 | 初始化校验失败 |

> 说明：野花 / 野草的旧版（v1.0.0）失效，新版（v1，走 npm registry）可用，故保留新版。
