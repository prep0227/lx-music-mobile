# agent.md — LX Music 移动版 AI 协作指南

> 面向在本仓库执行「细节改动 / 小功能新增」的 AI 编码代理，也适用于新加入的人类贡献者。
> 目标不是复述项目介绍，而是把**既有约定、标准改法、必踩的坑**固化成可执行规则。
>
> 核对基线：`v1.9.2` / `versionCode 79`（commit `0669d1b`，fork 原始状态，尚无二次开发）。若本文与代码不一致，**以代码为准**，并顺手修正本文。
> 体例沿用同作者桌面版仓库的 `agent.md`，但**本仓库是 React Native 应用，架构与桌面版完全不同**：没有 Electron、没有主/渲染进程、没有 SQLite 业务库、没有 CSS Modules。具体规则一律以本文件为准。

---

## 0. 一分钟速览

- 这是一个 **React Native 0.73.11 + React 18.2 + TypeScript** 的 Android 音乐播放器。Hermes 开启、新架构关闭；README 明确「目前没有计划支持 iOS 和 HarmonyOS NEXT」。
- 导航用 **`react-native-navigation`**（RNN，原生导航），不是 `react-navigation`、不是 Expo Router。
- **README 写的「Redux」是过时描述**。真实状态是 `src/store/<域>/state.ts` 里的可变普通对象 + `global.state_event` 事件总线 + `hook.ts` 里手写的 `useState`/`useEffect` 订阅。
- 别名**只有 `@` → `./src`**（其余 `@store` / `@components` 等都在配置里被注释掉了）。
- 文案是 **3 个语言文件**（`zh-cn` / `zh-tw` / `en-us`），不是桌面版的 4 个。
- 三句话记住改法：**设置加在 `config/defaultSetting.ts` + `types/app_setting.d.ts`**，**页面加在 `screens/` + `navigation/` 的 3 处注册**，**文案加在 3 个语言 json**。
- 开发切 **`dev` 分支**，PR 也回 `dev`；新功能先开 Issue（README「贡献代码」小节）。

---

## 1. 技术栈事实（以 package.json 为准）

| 维度 | 事实 | 备注 |
| --- | --- | --- |
| React Native | `0.73.11` | `newArchEnabled=false`、`hermesEnabled=true`（`android/gradle.properties`） |
| React | `18.2.0` | 函数组件 + hooks 为主 |
| 语言 | TypeScript `^5.9.3` | 493 个 `.ts/.tsx` + 101 个 `.js/.jsx`；`skipLibCheck: true` |
| 导航 | `react-native-navigation 7.39.2` | 屏幕名 `lxm.*`，见 §5 R3 |
| 播放 | `react-native-track-player`（GitHub fork，锁 commit） | JS 封装全在 `src/plugins/player/` |
| 状态 | 自研可变单例 + 事件总线 | **无 Redux**，见 §3.1 |
| 持久化 | `@react-native-async-storage/async-storage` + 文件 | Next Storage（Room/SQLite 后端），自研 50 万字符分片 |
| 构建 | Metro + Babel `module-resolver` | `metro.config.js` 把 `buffer` 映射到 `@craftzdog/react-native-buffer` |
| 原生 | 5 个自研 Android 模块（Java） | `Cache` / `Crypto` / `Lyric` / `UserApi` / `Utils`，只在 Java 侧注册 |
| CI | GitHub Actions | PR → `dev` 跑 `npm ci` + `lint` + `build-test`；`master` 打包多 ABI APK |
| 协议 | Apache-2.0 + README 末尾补充协议 | 有版权数据 24 小时清除等非商业约束，改分发逻辑前先读 |

### 1.1 启动与数据流

```
index.js
  ├─ import './shim'              → global.Buffer = require('buffer').Buffer
  └─ import './src/app'           → 挂 global（config/globalData.ts）
        ├─ listenLaunchEvent()    → RNN registerAppLaunchedListener
        ├─ getFontSize() + windowSizeTools.init()
        └─ await init()           → src/core/init/index.ts，严格串行 11 步
             设置 → 主题 → i18n → 自定义源 → API 源 → 播放服务 → 播放器
             → 数据 → 公共状态 → 同步(不 await)
        └─ initNavigation()       → registerScreens + setRoot + pushHomeScreen

运行时：
  TrackPlayer 原生事件 → src/plugins/player/service.ts
    → global.app_event.*            (src/event/appEvent.ts，命令类)
    → src/core/init/player/* 订阅
    → src/store/<域>/action.ts 改写可变 state
    → global.state_event.*          (src/event/stateEvent.ts，状态类)
    → src/store/<域>/hook.ts 的 useState/useEffect → UI 重渲染

  ⚠ Event.emit 用 setImmediate 异步派发：action 调用后 state 立即变，
     但订阅者回调在下一个 tick 才执行。
```

---

## 2. 代码地图：改什么去哪里

| 需求 | 落点 |
| --- | --- |
| 新增设置项 | `src/config/defaultSetting.ts` + `src/types/app_setting.d.ts` + 设置页 `screens/Home/Views/Setting/` + 3 语言文案（R1） |
| 新增一个状态域 | `src/store/<域>/{state,action,hook}.ts` + 必要时 `src/event/stateEvent.ts` + `src/core/init/`（R2） |
| 新增页面 / 屏幕 | `src/screens/` + `src/navigation/` 的 screenNames / registerScreens / navigation 三处 + `COMPONENT_IDS`（R3） |
| 新增文案 | `src/lang/{zh-cn,zh-tw,en-us}.json`（R4） |
| 改主题配色 | `src/theme/themes/createThemes.js` → `npm run build:theme` 生成 `themes.ts`，**不要手改 themes.ts**（R5） |
| 新增音源 | `src/utils/musicSdk/<id>/` + `index.js` 三处注册 + `types/common.d.ts` 的 `OnlineSource` + 3 语言 `source_real_*`/`source_alias_*`（R6） |
| 更新 APK 内置自定义源 | `tools/builtin-sources/`（extract→verify→generate）→ `src/assets/builtinUserApis.ts`，并递增 `src/utils/builtinUserApi.ts` 的 `BUILTIN_VERSION` |
| 新增原生能力 | `src/utils/nativeModules/` 封装 + `android/app/src/main/java/cn/toside/music/mobile/` 实现 + `MainApplication.java` 注册包（R7） |
| 播放器行为 | `src/core/player/`（业务）→ `src/plugins/player/`（TrackPlayer 适配）→ `src/core/init/player/`（事件胶水） |
| 数据持久化 | `src/plugins/storage.ts`（KV，含分片）/`src/utils/data.ts`（业务读写/`storageDataPrefix` key 表）/`src/utils/fs.ts`（文件） |
| 同步 | `src/plugins/sync/` + `src/store/sync/` + `src/event/listEvent.ts` / `dislikeEvent.ts` |
| 桌面悬浮歌词 | `src/utils/nativeModules/lyricDesktop.ts` + `android/.../lyric/`（Android overlay 窗口） |

### 2.1 关键文件速查

| 路径 | 作用 |
| --- | --- |
| `index.js` / `shim.js` | 入口；`shim` 注入 `global.Buffer` |
| `babel.config.js` / `tsconfig.json` / `metro.config.js` | 别名 `@`、平台扩展名顺序、`buffer` 映射 |
| `src/app.ts` | 启动编排；初始化失败会弹 Boot Log 并 `exitApp()` |
| `src/config/globalData.ts` | 挂载 `global.lx` / `app_event` / `list_event` / `dislike_event` / `state_event` |
| `src/config/constant.ts` | `COMPONENT_IDS`、`storageDataPrefix`（所有存储 key）、`DEFAULT_SETTING` |
| `src/config/setting.ts` / `migrateSetting.ts` / `migrate.ts` | 设置初始化、v2 扁平化迁移、列表/元数据迁移；失败会强制退出 |
| `src/config/defaultSetting.ts` | 设置默认值（`version: '2.1'`），老数据靠 merge 补齐 |
| `src/core/init/index.ts` | 初始化 11 步的**唯一顺序来源** |
| `src/event/Event.ts` | 自写事件基类，`emit` 走 `setImmediate` |
| `src/event/{appEvent,stateEvent,listEvent,dislikeEvent}.ts` | 四套事件总线，事件名是类方法而非字符串常量 |
| `src/store/<域>/{state,action,hook}.ts` | 每个状态域三件套；`theme` 额外用 React Context |
| `src/lang/index.ts` / `i18n.ts` | `Message` 取三语言 key 交集；`useI18n()` 与 `global.i18n.t()` 两套入口 |
| `src/theme/themes/{createThemes.js,themes.ts,index.ts}` | 生成器 / 生成物 / 运行时拍平与 `var()` 替换 |
| `src/plugins/storage.ts` | AsyncStorage 封装 + 分片（`@___PART_A___`，`limit = 500000`） |
| `src/utils/musicSdk/` | 80 个文件；与桌面版 47 个文件字节级相同 |
| `src/utils/nativeModules/` | 6 个原生模块 JS 封装 |
| `src/types/*.d.ts` | 16 个全局声明文件，两种写法混用（§3.9） |
| `publish/` | 版本/CHANGELOG 更新脚本，**不做打包** |

---

## 3. 先读：与直觉不符的事实

### 3.1 README 说 Redux，实际零 Redux；事件还是异步的

`package.json` 里没有 `redux` / `react-redux` / `@reduxjs/toolkit`。`src/store/index.ts` 只剩一个空的 `useGetter`，`src/store/Provider/Provider.tsx` 整文件被注释。真实机制：

```ts
// src/store/setting/state.ts —— 可变普通对象，不是 store
const state: InitState = { setting: { ...defaultSetting } }
export default state

// src/store/setting/action.ts —— 直接改，再发事件
state.setting = next
global.state_event.configUpdated(keys)

// src/store/setting/hook.ts —— 手写订阅
export const useSettingValue = <T extends keyof LX.AppSetting>(key: T) => {
  const [value, update] = useState(state.setting[key])
  useEffect(() => {
    const handler = (keys: Array<keyof LX.AppSetting>) => {
      if (!keys.includes(key)) return
      update(state.setting[key])
    }
    global.state_event.on('configUpdated', handler)
    return () => { global.state_event.off('configUpdated', handler) }
  }, [key])
  return value
}
```

`src/event/Event.ts` 的 `emit` 包在 `setImmediate` 里，**`action()` 返回时 state 已变，但订阅者还没跑**。不要写「调用 action 后立即断言 UI 已更新」的同步逻辑。

### 3.2 `Provider` 不是 Redux Provider，是 ThemeProvider

`src/store/Provider/index.ts` 只有 `export { default as Provider } from './ThemeProvider'`。它在 `navigation/registerScreens.tsx` 的 `WrappedComponent` 里给**每个 RNN 屏幕单独包一层**，所以主题 Context 是按屏幕隔离的多实例，不是全局单例。

### 3.3 别名只有 `@`，且平台后缀优先级藏在 Babel 里

`babel.config.js` 的 `module-resolver`：`alias: { '@': './src' }`，`extensions` 顺序是 `.android.ts` → `.ios.ts` → `.android.tsx` → `.ios.tsx` → `.tsx` → `.ts` → `.android.js` → …。`tsconfig.json` 则写 `paths: { "@/*": ["./src/*"] }`，其余 `@config` / `@store` / `@components` 等**全部被注释**。目前 `src/` 下没有任何 `.android.*` / `.ios.*` 文件，但将来新增时会被优先解析。

### 3.4 主题是扁平字符串色表，不是 CSS 变量

RN 没有 CSS 变量。组件用 `const theme = useTheme()`，取 `theme['c-primary']` / `theme['c-content-background']`。主题配置里出现的 `'var(c-primary-light-600-alpha-700)'` 是**自定义占位符**，由 `src/theme/themes/index.ts` 的正则 `/^var\((.+)\)$/` 在运行时替换。

`createThemes.js` 顶部注释说「重新构建 index.json」，**实际写出的是 `themes.ts`**（4036 行 `/* eslint-disable */` 生成物）。自动深色时 `getTheme()` 硬编码切到内置 `black` 主题。

### 3.5 i18n 是 3 语言，key 类型取交集，且有两套 `t()`

`src/lang/` 下 `zh-cn.json` / `zh-tw.json` / `en-us.json` 各 520 个 key。`src/lang/index.ts` 的 `Message` 是三个 `Record` 的**联合**，`keyof Message` 对联合取交集——**漏改任一语言文件会收缩 key 类型，导致全仓 `t()` 报错**。

- 组件里：`import { useI18n } from '@/lang'`，`const t = useI18n()`（响应语言切换）
- 非组件模块：`global.i18n.t('key', { ... })`（无响应性，且**初始化第 3 步之后才存在**）

### 3.6 AsyncStorage 不是简单 KV

`src/plugins/storage.ts` 有自研分片：超过 500000 字符会切成 `@___PART_A___<key><i>`，主 key 存分片 key 数组；还要兼容 v1.4.0 前的旧格式 `@___PART___`。`android/gradle.properties` 里 `AsyncStorage_useNextStorage=true` 表示底层是 Room/SQLite。写迁移脚本时不能只 `getItem('@list__x')`。

### 3.7 内置音源不提供播放 URL；APK 内置的是自定义源脚本

`src/utils/musicSdk/api-source-info.ts` 在 mobile 是**空数组**，`supportQuality` 为空。实际播放依赖**自定义源脚本**：由 `core/init/userApi/` + `core/apiSource.ts` 驱动，脚本在原生 `UserApiModule`（QuickJS）里执行。`api-source.js` 找不到 API 会直接 `throw new Error('Api is not found')`。这点与桌面版差别很大。

从 v1.9.2 起，APK **内置 9 个经验证可用的自定义源脚本**（`src/assets/builtinUserApis.ts`，压缩 base64），首次启动由 `src/utils/builtinUserApi.ts` 用 pako 解压写入 AsyncStorage；带版本号 `@builtin_user_apis_version`，版本变化时清理旧内置源重装，用户自建源不受影响。生成 / 验证 / 更新这套内置源见 `tools/builtin-sources/README.md`。注意这仍属于"自定义源脚本"，不是把官方 SDK 音源（酷我/酷狗等）的播放能力内置进来——后者在 mobile 依旧不可用。

### 3.7.1 AI 推荐（音乐推荐页）与桌面端同步

移动端 `utils/aiRecommend.ts` + `screens/Home/Views/AiRecommend/` 与桌面端 `renderer/utils/aiChat/` 是**同一套两阶段推荐契约的不同端实现**：模型只做意图解析与挑选写理由，搜索 / 打分 / 过滤 / 去重 / 播放全部本地完成；`utils/aiScore.ts` 与桌面端 `common/utils/aiScore.ts` 内容一致，改一端要同步另一端，并跑 `npm test`（11 项打分单测）。

避坑（桌面端踩过并已修复，移动端已同步）：
- **微调必须重新解析意图**：「更慢 / 更快 / 纯音乐」不能只在原 `intent.queries` 上追加关键词，因为参照曲目（seeds）带 0.5 固定加分，会一直占住前排，微调看起来毫无效果。正确做法是把方向词并入原始需求重走 `recommend()`，让模型给出符合新方向的 seeds。页面用 `lastDemand` / `lastChipQueries` ref 保存原始输入支持连续微调。
- 榜单卡片（`getBoardCard`）没有 intent，不显示微调按钮。
- `clearAiSearchCache()` 目前只定义未接线（桌面端同样如此），切换 AI 配置后缓存不失效属已知行为。

### 3.8 iOS 是模板壳，不可作为产品构建

`ios/` 只有 RNN 模板（11 个文件），`AppIcon.appiconset/Contents.json` 是空的，没有 Podfile.lock。5 个自研原生模块**只有 Java 实现**，`MainApplication.java` 手工注册 `CachePackage` / `LyricPackage` / `UtilsPackage` / `CryptoPackage` / `UserApiPackage`。iOS 上 `NativeModules.UtilsModule` 等必然是 `undefined`。README 明确不计划支持 iOS。`package.json` 里的 `ios` 脚本不代表能跑。

### 3.9 全局类型两种写法混用，且 `.d.ts` 不被类型检查

`src/types/` 16 个文件里：
- 写法 A：无 import/export 的全局脚本，`declare namespace LX { ... }`（`common.d.ts`、`music.d.ts`、`list.d.ts`…）；`utils.d.ts` 甚至在顶层裸写 `MakeOptional` 等工具类型。
- 写法 B：有 `import type` 的模块 + `declare global { namespace LX }`（`app.d.ts`、`app_setting.d.ts`、`player.d.ts`、`theme.d.ts`）。

写法 A 的文件**一旦被加上任意 import/export 就变成模块**，`LX.*` 会全仓报错。另外 `skipLibCheck: true` 会跳过 `.d.ts` 内部检查，`src/lang/index.ts` 等处还有 `@ts-expect-error` 压错——类型并不完备，别指望 `tsc` 兜住所有问题。

---

## 4. 硬性规则

### 4.1 TypeScript

- `.ts` / `.tsx` 新增变量/函数必须标类型；禁止无说明的 `any`。
- 全局类型挂在 `LX.*`，新增领域类型放 `src/types/` 对应文件，**保持该文件原有写法**（脚本式 vs `declare global` 式），不要混改。
- 类型导入用 `import { type Foo } from '...'`。
- 不用 `enum` 时优先 `as const`；`COMPONENT_IDS` 是既有 `enum`，跟随现状即可。
- 不要新增 `// @ts-expect-error`；仓库里现存的是历史包袱。
- **CI 不跑 `tsc --noEmit`**，lint 虽做类型感知解析但不出类型错误报告，改完类型要自己确认。

### 4.2 代码风格（standard + 项目覆盖，`.eslintrc.cjs`）

| 规则 | 要求 |
| --- | --- |
| 分号 | **不加** |
| 引号 | 单引号；模板字符串除外 |
| 缩进 | 2 空格、LF、文件末尾空行、去行尾空格（`.editorconfig`） |
| 函数括号 | **关键字与括号之间无空格**：`async() => {}`、`function foo() {}`（`space-before-function-paren: never`） |
| 相等 | 允许 `==`（`eqeqeq` 关闭） |
| 尾逗号 | 多行对象/数组/参数必须有（`comma-dangle: always-multiline`） |
| 声明 | `no-var: error`；`prefer-const` 关闭但建议能 const 就 const |
| 注释 | 中文注释；保留既有被注释掉的代码（仓库有意保留历史实现） |
| 忽略 | `test.js`、`*Test.ts`、`*.min.js` 不参与 lint |

`.ts/.tsx` 额外套 `standard-with-typescript` 且 `parserOptions.project: './tsconfig.json'`；`require-atomic-updates` 设为 `error` 但 **`allowProperties: true`**（允许 `await` 后改对象属性）。JS 文件用 `@babel/eslint-parser`。

> ⚠️ 外部格式化工具务必确认不会把 `async() =>` 改成 `async () =>`。

### 4.3 样式与主题

- 用 `StyleSheet.create` 或内联 style 对象，**颜色一律 `useTheme()` 取**，禁止硬编码 `#fff` / `rgba(...)`（深色主题会翻车）。
- 主题色 key 见 `src/types/theme.d.ts` 的 `LX.ThemeColors` / `LX.ActiveTheme`；常用 `c-primary`、`c-font`、`c-content-background`、`c-primary-font`、`c-button-background`。
- 组件里不写 `if (isDark)` 分支样式；深浅由 `getTheme()` 换主题 id 实现（自动深色 → `black`）。
- 改默认主题配置后必须跑 `npm run build:theme`；**`src/theme/themes/themes.ts` 是生成物，不要直接编辑**。
- 字体大小用 `useFontSize()`，状态栏样式走 `getStatusBarStyle(theme.isDark)`。

### 4.4 i18n

- key 命名 `<区域>__<语义>`（如 `player__loading`、`deep_link__handle_error_tip`），通用词用短名（`cancel`、`confirm`）。
- **3 个语言文件必须同步**；`Message` 取交集，漏一个会让 `t()` 类型收缩。
- 插值用 `{name}`：`t('change_position_music_multi_title', { num })`。
- 兜底语言 `zh_cn`；`fallbackLocale` 在 `src/lang/i18n.ts`。
- 组件用 `useI18n()`，非组件用 `global.i18n.t()`，**别混**。新增语言还要看 `src/lang/Readme.md` 的 locale 命名对照表。

### 4.5 状态

- 新状态域放 `src/store/<域>/`，按 `state.ts`（可变对象）+ `action.ts`（改写 + 发事件）+ `hook.ts`（`useState`/`useEffect` 订阅）三件套。
- 跨组件共享状态**不允许**写在组件内部；也不要引入 Redux/Pinia/Zustand。
- `hook.ts` 的 `useEffect` 必须返回 `off` 清理函数，否则屏幕切换会泄漏监听。
- 事件名在 `src/event/stateEvent.ts` 里以**类方法**定义，类型由 `StateEventTypes` 自动推导，不用手写事件名联合。
- 小域可用局部 `event.ts`（参考 `dislikeList` / `userApi`），不要什么都塞进 `global.state_event`。

### 4.6 事件与播放器

- 命令类事件走 `global.app_event`（`play`/`pause`/`musicToggled`/`playerError`…），状态变更走 `global.state_event`，同步类走 `list_event` / `dislike_event`。
- 事件**异步派发**，不要依赖「emit 之后订阅者已执行」。
- 业务代码只调 `src/core/player/`；**不要在业务层直接 import `react-native-track-player`**，所有原生 API 封装在 `src/plugins/player/`。
- fork 版专有 API（`isCached` / `getCacheSize` / `clearCache` / `updateNowPlayingTitles` / `destroy` / `audioOffload`）不能按官方文档推断行为。

### 4.7 兼容与依赖

- **不要升级** `react-native`、`react-native-navigation`、`@react-native/*`：`.ncurc.js` 的 `reject` 明确禁止升级，`package.json` 的 `overrides` 也锁了 `fast-xml-parser` / `minimatch` / `lodash`。
- 4 个依赖是 GitHub fork + 精确 commit：`react-native-track-player` / `react-native-background-timer` / `react-native-file-system` / `react-native-local-media-metadata`。改它们等于换原生实现，属独立任务。
- 新增依赖先确认 Apache-2.0 兼容与包体；需要原生代码时优先评估现有 5 个模块能否复用。
- `dependencies-patch.js` 的 `patchs` 数组当前为空、无 `postinstall` 引用、CI 也不调用——别以为装完依赖会自动打补丁。
- 改设置结构要考虑 `config/migrateSetting.ts` 与 `config/migrate.ts`；迁移失败会**强制退出 App**。

### 4.8 Diff 纪律（对 AI 代理的额外约束）

1. **禁止顺手重构**：不重排 import、不统一引号、不格式化整个文件。
2. **禁止批量升级**依赖；`package-lock.json` 只在确实新增依赖时变动。
3. 改动前先 `Grep` 确认是否已有同类实现（工具函数、组件、i18n key）。
4. 不确定业务语义时**先问**，不要猜写死字符串或数值。
5. 音源 SDK 与桌面版大量文件字节级相同，**改这里要考虑桌面版是否需同步**；不要单方面把 mobile 改成分叉实现。

---

## 5. 标准作业流程（Recipe）

### R1 新增一个设置项

1. `src/types/app_setting.d.ts`：`LX.AppSetting` 里加扁平点号键（如 `'player.isShowX': boolean`）。
2. `src/config/defaultSetting.ts`：给默认值（老用户靠 merge 补齐，通常不必写迁移）。
3. 设置页 `src/screens/Home/Views/Setting/`：沿用现有控件与 `useSettingValue('player.isShowX')`。
4. 3 个语言 json 加文案。
5. 运行时更新走 `src/core/common.ts` 的 `updateSetting()`（内部 `settingActions.updateSetting` + `throttleSaveSetting` 落盘），**不要直接改 state**。
6. 只有默认值需按旧值推导或键语义变化时，才动 `src/config/migrateSetting.ts` 并升 `defaultSetting.version`。

### R2 新增一个状态域

1. `src/store/<域>/state.ts`：`export interface InitState` + `export default` 可变对象。
2. `src/store/<域>/action.ts`：默认导出对象，方法内 mutate state 后调 `global.state_event.xxx(...)`。
3. 若事件不存在，在 `src/event/stateEvent.ts` 的 `StateEvent` 类里加一个方法：`xxxUpdated(payload) { this.emit('xxxUpdated', payload) }`。
4. `src/store/<域>/hook.ts`：`useState(state.xxx)` + `useEffect` 里 `on/off`，**必须返回清理函数**。
5. 需要启动时初始化的，在 `src/core/init/index.ts` 的串行链里插入（`bootLog` 打点），注意它严格串行、部分步骤故意不 `await`。

### R3 新增一个页面 / 屏幕（6 处，缺一不可）

1. `src/screens/<Name>/index.tsx` 新建组件。
2. `src/screens/index.ts` 加 `export { default as X } from './X'`。
3. `src/navigation/screenNames.ts` 加 `export const X_SCREEN = 'lxm.XScreen'`。
4. `src/navigation/registerScreens.tsx` import 并 `Navigation.registerComponent(X_SCREEN, () => WrappedComponent(X))`（务必走 `WrappedComponent`，否则拿不到主题 Context）。
5. `src/navigation/navigation.ts` 加 `pushXScreen(componentId, …)`，带上 `theme['c-content-background']` 与 `getStatusBarStyle(theme.isDark)`。
6. `src/config/constant.ts` 的 `enum COMPONENT_IDS` 加一项，并在页面内 `setComponentId(COMPONENT_IDS.x, componentId)`——否则 `usePageVisible` / `DrawerLayoutFixed` 的可见性判断会漏掉该页。

最后补 3 语言文案。RNN 的 `setRoot` 与屏幕栈编排在 `src/navigation/index.ts` / `regLaunchedEvent.ts`。

### R4 新增文案

1. 先 `Grep` 现有 key，能复用就复用。
2. 同时改 `src/lang/zh-cn.json` / `zh-tw.json` / `en-us.json`，保证 key 集合一致。
3. 跑一次 `npm run lint`；`Message` 交集变化会在 `.ts` 里暴露。
4. 术语：`songlist` 用「歌单」、`list` 用「列表」、`dislike` 用「不喜欢」。

### R5 改主题

1. 改 `src/theme/themes/createThemes.js`（17 个内置主题定义、调色算法在 `utils.js` / `colorUtils.js`）。
2. 跑 `npm run build:theme` 重新生成 `themes.ts`。
3. 组件里只用 `useTheme()` 取色，不硬编码。
4. 自定义 `var(...)` 占位符的解析在 `src/theme/themes/index.ts`，加新占位符要同步改那里的替换逻辑。

### R6 新增音源

1. `src/utils/musicSdk/<id>/`：实现 `index.js` 及 `musicSearch` / `songList` / `leaderboard` / `hotSearch` / `lyric` / `pic` / `comment` 等能力（参考 `kw/`）。
2. `src/utils/musicSdk/index.js`：**三处**都要加——`import`、`sources.sources` 数组、`sources` 对象。漏一处则 `init()` 或聚合搜索不生效。
3. `src/types/common.d.ts` 的 `OnlineSource` 联合类型加新 id（全仓 30+ 处依赖）。
4. 3 语言加 `source_real_<id>` / `source_alias_<id>`。
5. 需要内置音质时补 `api-source-info.ts` 的 `supportQualitys`（**mobile 当前是空数组，内置源不提供播放 URL**）。
6. 各 store 会遍历 `musicSdk.sources` 按能力过滤生成 UI 列表，新源必须实现对应方法才会出现。

### R7 新增原生模块能力（仅 Android）

1. `src/utils/nativeModules/<name>.ts`：从 `NativeModules` 取模块并封装类型。
2. `android/app/src/main/java/cn/toside/music/mobile/<name>/`：实现 `*Module.java` + `*Package.java`。
3. `MainApplication.java` 的 `getPackages()` 手工注册新 Package。
4. 记得 iOS 没有对应实现，调用前需判断平台或接受 `undefined`。

---

## 6. 陷阱清单

| # | 现象 | 原因 | 正确做法 |
| --- | --- | --- | --- |
| 1 | 按 Redux 找 `Provider` / `dispatch`，找不到 | README 过时，实际是可变单例 | 用 `src/store/<域>/action.ts` + `hook.ts`（§3.1） |
| 2 | action 调用后 UI 没立刻变 | `Event.emit` 走 `setImmediate` | 不要写同步断言；需要即时反馈就直接读 state |
| 3 | 屏幕里 `useTheme()` 拿到默认绿主题 | 没走 `WrappedComponent` 注册，或新屏幕漏包 Provider | 按 R3 第 4 步注册（§3.2） |
| 4 | 改了 `themes.ts` 结果被覆盖 | 它是 `build:theme` 的生成物 | 改 `createThemes.js` 后重新生成 |
| 5 | 主题里 `var(...)` 显示成字面字符串 | 那是自定义占位符，不是 CSS 变量 | 新占位符要同步改 `themes/index.ts` 的替换正则 |
| 6 | 新增文案后全仓 `t()` 报类型错 | `Message` 取三语言 key 交集，漏改一个文件会收缩类型 | 3 个 json 同步改（§3.5） |
| 7 | 非组件模块里 `global.i18n` 为 `undefined` | 它在 `init()` 第 3 步才创建 | 组件用 `useI18n()`；模块内确保调用时机在初始化之后 |
| 8 | 大歌单读出来不完整 | AsyncStorage 有 50 万字符分片 + 两代格式 | 一律走 `src/plugins/storage.ts` / `src/utils/data.ts`，别直接 `AsyncStorage.getItem` |
| 9 | 设置迁移失败直接闪退 | `initSetting()` 迁移失败会弹窗并 `exitApp()` | 改设置结构前先备份数据、在真机/模拟器验证迁移 |
| 10 | 找不到播放 URL、`Api is not found` | `api-source-info.ts` 是空数组，内置源不提供 URL | 配置自定义源；检查 `common.apiSource` 是否为 `user_api/*` |
| 11 | 业务层 import `react-native-track-player` 报错/行为异常 | 用的是 fork 版专有 API | 统一走 `src/plugins/player/` |
| 12 | `@store/...`、`@components/...` 解析失败 | 这些别名在 Babel/tsconfig 里被注释 | 只用 `@/…` |
| 13 | 新增 `.android.ts` 后同名的 `.ts` 不生效 | Babel `extensions` 把平台后缀排在前面 | 明确平台文件命名，避免无意的同名覆盖（§3.3） |
| 14 | `LX.*` 突然全仓报未定义 | 脚本式 `.d.ts` 被加了 import/export 变成模块 | 保持 `src/types/` 各文件原有写法（§3.9） |
| 15 | `global.Buffer` 行为与 Node 不一致 | 实际是 `@craftzdog/react-native-buffer`，类型却声明为 `'buffer'` | 涉及加密/pako/iconv-lite 时按 RN 环境验证 |
| 16 | iOS 构建或运行崩 | 5 个原生模块只有 Java 实现，iOS 仅模板壳 | 只做 Android；README 明确不计划支持 iOS |
| 17 | `npm update` / 升级 RN 后构建炸 | 版本被 `.ncurc.js` 与 `overrides` 刻意锁死 | 不升级核心依赖（§4.7） |
| 18 | 以为 `dependencies-patch.js` 会自动打补丁 | `patchs` 为空、无 postinstall、CI 不调用 | 需要时手工填 `patchs` 并手工执行 |
| 19 | 初始化顺序改乱后功能莫名失效 | `core/init/index.ts` 严格串行，部分步骤故意不 await | 改动前先读完整 11 步与 `bootLog` 打点 |
| 20 | 类型问题漏到运行时 | CI 只跑 lint + bundle，没有 `tsc --noEmit`，且 `skipLibCheck: true` | 自己确认 `.d.ts` 与新增类型；别依赖 CI 兜底 |

---

## 7. 验证清单

### 7.1 命令

```bash
npm ci                    # 首次；Node >= 18（.nvmrc 为 v18，CI build-test 用 node 20）
npm run lint              # 全仓静态检查，扫 .js/.jsx/.ts/.tsx
npm run lint:fix          # 自动修格式；跑完看 diff，确认没把 async() 改成 async ()
npm test                  # AI 推荐打分纯函数单测（11 项，零新依赖）
npm run start             # Metro
npm run dev               # react-native run-android --active-arch-only
npm run build:theme       # 仅在改 createThemes.js 后需要
npm run build-test        # 只打 JS bundle，验证 Metro 能解析；CI 的 PR 检查用它
npm run pack:android      # Windows：cd android && gradlew.bat assembleRelease
npm run publish           # 只更新版本号与 CHANGELOG，不打包
```

> `npm run publish` 会改 `package.json` 的 `version`/`versionCode` 与 `publish/version.json`、`CHANGELOG.md`，**不要为了验证随手执行**。
> CI：PR → `dev` 跑 `npm ci` + `lint` + `build-test`；push → `master` 由 `./gradlew assembleRelease` 产出 4 个 ABI + universal APK；push → `beta` 只打包不发 Release。
> 本地打包需 `android/keystore.properties` 与签名文件（CI 从 Secrets 注入），缺签名时先跑 debug 包。

### 7.2 手动验证矩阵

| 场景 | 关注点 |
| --- | --- |
| 深浅主题 | `useTheme()` 取色是否齐全、自动深色是否切到 `black`、状态栏样式 |
| 3 种语言 | 是否显示成原始 key、长文案是否溢出 |
| 字体大小 | `useFontSize()` 相关布局是否塌陷 |
| 屏幕导航 | RNN push/pop、`componentId` 是否正确注销、`usePageVisible` 是否生效 |
| 播放器 | 后台播放、耳机/锁屏控制、切歌、缓冲、URL 刷新重试、进度恢复 |
| 自定义源 | 无自定义源时的错误提示；`user_api` 脚本在原生 QuickJS 中执行是否成功 |
| 数据迁移 | 老版本设置/歌单读出来是否正确；失败是否会误触发 `exitApp()` |
| 桌面悬浮歌词 | Android overlay 权限、锁屏窗口、颜色/位置设置 |
| 低版本 Android | README 声明 Android 5+；注意 `getIsSupportedAutoTheme()` 等版本分支 |
| 断网 / 请求失败 | 15s 超时、错误提示是否走 i18n、是否有兜底 UI |

非 UI 改动（设置、存储、原生模块）**必须真机/模拟器重启 App 再走一遍**，确认 AsyncStorage 落盘生效；原生模块改动还要重新编译 APK（Metro reload 不够）。

### 7.3 环境

- 环境搭建参照 README 里的外部文档 `https://lyswhut.github.io/lx-music-doc/mobile/use-source-code`。
- `FAQ.md` 已废弃（正文全被注释，指向外部站）；`doc/` 目前只有一张 icon 图。
- `node_modules` 不入库，clone/fork 后先 `npm ci`；4 个 GitHub fork 依赖需要能访问 GitHub 才能安装。

---

## 8. 交付格式

一次改动的回复应包含：

1. **改动说明（2–4 句）**：动了哪些文件、改了什么、是否新增文件。
2. **文件清单表**：

| 文件 | 改动 | 新增 |
| --- | --- | --- |
| `src/config/defaultSetting.ts` | 增加 `player.isShowX` 默认值 | 否 |

3. **手动验证步骤**：编号 + 可复现路径（从哪个入口进、看什么现象）。
4. **风险与未覆盖项**：只在 Android 验证过、涉及原生模块需重编译、迁移未覆盖旧数据等，不要隐瞒。

---

## 9. 常见任务的反面示例

| 不要这样做 | 为什么 |
| --- | --- |
| 引入 Redux / Zustand「统一状态管理」 | 与现有可变单例 + 事件总线冲突，属架构级改造 |
| 把 `src/store/Provider/Provider.tsx` 的注释代码恢复 | 那是历史残留，Provider 现在是 ThemeProvider |
| 直接编辑 `src/theme/themes/themes.ts` | 生成物，会被 `npm run build:theme` 覆盖 |
| 硬编码颜色写死 `#fff` | 深色主题翻车，且 `black` 主题是唯一内置深色 |
| 新增文案只改 `zh-cn.json` | 三语言交集收缩，全仓 `t()` 报类型错 |
| 在业务层直接调 `TrackPlayer` | 绕过 fork 版封装，缓存/URL 刷新逻辑失效 |
| 直接 `AsyncStorage.getItem('@list__x')` | 绕过 50 万字符分片，大歌单读不全 |
| 给脚本式 `.d.ts` 随手加 `import` | 变成模块，`LX.*` 全仓失效 |
| 顺手 `npm update` 或升级 RN / RNN | 版本被刻意锁死，fork 依赖与原生代码强绑定 |
| 把桌面版 `agent.md` 的规则直接搬来用 | 桌面版是 Electron 三进程 + better-sqlite3 + CSS 变量 + 4 语言，这里全不是 |

---

## 10. 长期项目文档

跨多次会话推进的功能，其设计、规划、完成情况与点子池维护在独立文档中，**动工前先读**。当前长期文档覆盖「听歌档案 + AI 音乐推荐」两条二次开发主线，以及本机 Android 环境与调试链路。

| 文档 | 主题 | 状态 |
| --- | --- | --- |
| `doc/secondary-dev-goals.md` | 听歌档案与 AI 音乐推荐的移动版目标、统计与推荐口径、分期验收 | M0–M6 全部完成；剩余红米 K70 真机项见文档 M6 |
| `doc/android-dev-setup.md` | Windows 下的 JDK / Gradle / 签名 / 构建配置，模拟器与 Metro 调试链路，常见排查 | 环境已就绪，可构建可调试 |

约定：
- 新增长期功能时按同样方式建文档并登记到本表；每次推进后同步更新任务状态与变更日志，新点子先记入点子池再排期。
- **与桌面版仓库的关系**：`src/utils/musicSdk/` 有 47 个文件与桌面版字节级相同，音源相关改动要考虑是否需要同步到 `lx-music-desktop`；但状态管理、导航、持久化、主题、i18n、构建链路都是各自独立的，不要跨仓库套用实现。
- 文档与代码不一致时**以代码为准**，并顺手校正核对基线、统计数字与模块路径——README 里「Redux」这条过时描述就是前车之鉴。

---

_本文档随代码演进。修改架构性内容（新增原生模块、改初始化顺序、改事件总线、换导航库）时，请同步更新对应章节。_
