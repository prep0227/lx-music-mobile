# Android 二次开发环境与调试指南

> 面向 Windows + Android Studio 的本机开发环境，覆盖从工具链准备、签名配置到模拟器调试的完整链路。
>
> 适用基线：LX Music 移动版 `v1.9.2` / `versionCode 79`；React Native `0.73.11`、AGP `8.6.1`、Gradle `8.8`、Hermes、新架构关闭。
> 本文只记录环境与构建口径；功能设计见 `doc/secondary-dev-goals.md`，代码约定见根目录 `agent.md`。

---

## 1. 环境基线

| 组件 | 版本 / 位置 | 说明 |
| --- | --- | --- |
| 操作系统 | Windows x86_64 | 模拟器为 x86_64 镜像 |
| Android Studio | `D:\Android\Studio` | 含 SDK Manager / AVD Manager |
| Android SDK | `D:\Android\Sdk` | `ANDROID_HOME`、`ANDROID_SDK_ROOT` 均指向此处 |
| JDK（主） | `C:\Users\Prep\AppData\Local\Programs\Microsoft\jdk-21.0.6.7-hotspot` | `JAVA_HOME`，供 AGP 8.6.1 + Gradle 8.8 使用 |
| JDK（toolchain） | `D:\Android\JDK\jdk-17.0.21+9` | 专供 included build 的 Java 17 toolchain |
| Node | v20.19.5（nvm 管理） | 与 CI 一致；仓库 `.nvmrc` 写的 v18 与实际不符 |
| Gradle | 8.8（wrapper） | `android/gradle/wrapper/gradle-wrapper.properties` 指定 |
| Gradle 用户目录 | `D:\Android\Gradle` | 全局 `gradle.properties` 与 `init.d/` 脚本 |
| AVD 数据目录 | `D:\Android\Home\avd` | 由 `ANDROID_AVD_HOME` 或 SDK 默认位置决定 |

`android/gradle.properties` 中的项目级开关：`newArchEnabled=false`、`hermesEnabled=true`、`AsyncStorage_useNextStorage=true`、`reactNativeArchitectures=armeabi-v7a,arm64-v8a,x86,x86_64`。这些值不要随意改动。

---

## 2. 工具链准备

### 2.1 JDK 双版本

RN 0.73 的 `gradle-plugin` 以 included build 方式参与编译，其 `compileKotlin` 任务**硬性要求 Java 17 toolchain**；而 AGP 8.6.1 + Gradle 8.8 在 Java 21 下运行正常。因此本机同时保留两个 JDK：

- `JAVA_HOME` 指向 JDK 21，Gradle 主线程使用。
- JDK 17 通过用户级 `gradle.properties` 注册，供 toolchain 自动匹配：

  ```properties
  org.gradle.java.installations.paths=D:\\Android\\JDK\\jdk-17.0.21+9
  ```

只有 JDK 21 时，Gradle 会尝试联网自动下载 JDK 17，在受限网络下容易失败；显式注册路径最稳妥。

### 2.2 SDK 组件

- `build-tools;35.0.0`：`android/build.gradle` 内 `buildToolsVersion = "35.0.0"` 指定，需单独安装。
- 编译期 AGP 会按需补装 `build-tools;34.0.0` 与 `CMake 3.22.1`，属正常行为。
- 项目没有 `CMakeLists.txt` / `externalNativeBuild`，Hermes 使用预编译依赖，日常构建不需要 NDK。

### 2.3 Node 依赖

用 Node 20 执行 `npm ci`。本机沙箱环境下 `npm ci` 可能在中途被删除保护拦截（退出码非 0），此时**先检查包是否已完整解压**；若 `node_modules` 内容齐全只是 `.bin` 命令链接缺失，执行 `npm rebuild` 即可补齐，不必重来。

---

## 3. Gradle 构建链路

### 3.1 用户级配置

`D:\Android\Gradle\gradle.properties` 承载代理与 toolchain：

```properties
systemProp.http.proxyHost=127.0.0.1
systemProp.http.proxyPort=<当前会话端口>
systemProp.https.proxyHost=127.0.0.1
systemProp.https.proxyPort=<当前会话端口>
systemProp.http.nonProxyHosts=localhost|127.0.0.1|*.aliyun.com|*.tuna.tsinghua.edu.cn
systemProp.https.nonProxyHosts=localhost|127.0.0.1|*.aliyun.com|*.tuna.tsinghua.edu.cn
org.gradle.java.installations.paths=D:\\Android\\JDK\\jdk-17.0.21+9
```

代理端口是会话级的，换会话后若 JitPack / Maven 依赖解析报连接失败，更新两处 `proxyPort` 即可。阿里云镜像已覆盖绝大多数依赖，端口变更主要影响少量 JitPack 依赖。

### 3.2 镜像前置

`D:\Android\Gradle\init.d\aliyun-prepend.gradle` 把阿里云的 google / public / gradle-plugin 三个仓库前置到所有项目的 `buildscript.repositories` 与 `project.repositories`。本项目仓库声明写在 `android/build.gradle` 的 `buildscript` 块中，而不是 `settings.gradle` 的 `dependencyResolutionManagement` 里，所以需要这种覆盖方式才能生效。该文件位于用户级目录，对所有项目生效。

### 3.3 Wrapper 分发包

wrapper 指定 `gradle-8.8-all.zip`，缓存目录由 distribution URL 的 hash 决定：

```text
D:\Android\Gradle\wrapper\dists\gradle-8.8-all\6gdy1pgp427xkqcjbxw3ylt6h
```

下载受网络限制时可手动放入该目录，解压后创建 `.ok` 标记文件；此后 `./gradlew` 不再联网下载。

---

## 4. Release 签名

### 4.1 机制

`android/app/build.gradle` 定义两套签名：

- `debug`：固定使用 `app/debug.keystore`（`androiddebugkey` / `android`），无需额外配置。
- `release`：优先读取命令行属性 `MYAPP_UPLOAD_*`；未提供时回退到 `android/keystore.properties`。`buildTypes.release` 最终引用 `signingConfigs.release`，因此缺签名配置会让 release 构建直接失败。

### 4.2 配置文件

创建 `android/keystore.properties`（已加入 `.gitignore`）：

```properties
storeFile=release.jks
storePassword=<密钥库口令>
keyAlias=lx-key
keyPassword=<密钥口令>
```

`storeFile` 由 `file()` 在 **app 模块目录**（`android/app/`）下解析，所以写 `release.jks`；写成 `app/release.jks` 会错误指向 `android/app/app/release.jks`。

密钥库放在 `android/app/release.jks`。生成命令（PowerShell 单行）：

```powershell
keytool -genkeypair -v -keystore android/app/release.jks -alias lx-key -keyalg RSA -keysize 2048 -validity 10000 -storepass <口令> -keypass <口令> -dname "CN=prep, OU=dev, O=dev, L=dev, ST=dev, C=CN"
```

交互式 DName 询问结束时必须回答 `yes` 才确认；子字段填 `.` 表示留空，不会推进到确认步骤。用上面的非交互命令可绕开整个交互过程。

`.gitignore` 需包含 `*.jks`（原规则只有 `*.keystore`，不匹配 `.jks`），避免密钥库被误提交。

### 4.3 验证

```bash
./gradlew :app:signingReport
```

输出中的 `Store`、`Alias`、`SHA256` 应与 `keytool -list -v -keystore android/app/release.jks` 一致。当前密钥别名 `lx-key`，条目类型 `PrivateKeyEntry`，有效期至 2054 年。

---

## 5. 构建

```bash
# debug，仅编 x86_64（模拟器用）
./gradlew assembleDebug -PreactNativeArchitectures=x86_64

# debug，全 ABI
./gradlew assembleDebug

# release
./gradlew assembleRelease
```

产物位于 `android/app/build/outputs/apk/<debug|release>/`，文件名形如 `lx-music-mobile-v1.9.2-x86_64.apk`、`lx-music-mobile-v1.9.2-universal.apk`。`quick-md5` 等独立模块不跟随 `-P` 架构参数，仍会编译全 ABI，属正常现象。

`npm run build-test` 可做纯 JS bundle 打包验证，但会在仓库根目录生成 `index.android.bundle` 与 `res/`，验证后应清理。

---

## 6. 模拟器调试

### 6.1 设备配置

日常验证使用 AVD `K70_API36`，参数对齐目标真机红米 K70 的系统版本与屏幕比例：

| 参数 | 值 |
| --- | --- |
| 系统 | Android 16 / API 36，`system-images;android-36;google_apis;x86_64` |
| 分辨率 | 1080 × 2400（20:9） |
| 密度 | 420 dpi |
| 内存 | 4096 MB，堆 512 M |
| 设备模板 | `pixel_6` |

配置文件位于 `D:\Android\Home\avd\K70_API36.avd\config.ini`。AVD 管理工具（`avdmanager`、`emulator`）不在 PATH，需用全路径 `D:\Android\Sdk\cmdline-tools\latest\bin\avdmanager.bat`。

### 6.2 启动链路

```bash
emulator -avd K70_API36 -no-snapshot-load
adb devices
adb reverse tcp:8081 tcp:8081
```

> 刚开机时系统存储服务可能尚未就绪，立即安装 APK 偶发 `StorageManagerService` 空指针；等 `sys.boot_completed=1` 后再装即可。

debug APK **不内置 JS bundle**，必须连 Metro 才能启动，否则报 `Unable to load script`：

```bash
npm start
```

确认 `curl http://localhost:8081/status` 返回 `packager-status:running`，然后 force-stop 并重启 App：

```bash
adb shell am force-stop cn.toside.music.mobile
adb shell monkey -p cn.toside.music.mobile 1
```

### 6.3 冒烟测试要点

启动后会依次出现「谨防被骗提示」「许可协议」「通知与后台运行权限提醒」三个弹窗，处理完才进入主界面。系统级弹窗可以用 UI 树拿到精确坐标：

```bash
adb exec-out uiautomator dump /dev/tty
```

输出经 `sed 's/></>\n</g'` 展开后按 `bounds` 定位按钮。Git Bash 下 `adb shell` 的路径参数会被转义，用 `exec-out` 写到 `/dev/tty` 可绕开。

基础走查范围：首页各标签、歌单详情、返回导航、侧边栏六项、启动弹窗、长屏布局。无自定义源时会出现 `Api is not found` 与 `Failed to change the source` 错误并每 5 秒重试，这是预期行为，不是代码缺陷；配置自定义源后才会走正常播放链路。

---

## 7. 设备对齐策略

AVD 只能对齐 Android 版本、分辨率、密度等通用参数，**无法复现厂商 ROM**（HyperOS / 澎湃 OS）的后台保活、通知栏、悬浮窗与自启动权限策略；而这些正是音乐类应用的核心场景。

小米官方不提供 HyperOS 的 AVD 系统镜像；社区镜像项目（如 HyperOS-AVD）要求 Apple Silicon Mac + ARM64 模拟器，Windows x86_64 无法使用。因此：

- **模拟器**承担日常 UI / 布局 / 导航快速验证，用 `K70_API36`。
- **真机直连**承担后台播放、息屏续播、通知栏控制、悬浮歌词、权限弹窗等 HyperOS 强相关验证，这是唯一完整的对齐方式。

---

## 8. 常见排查

| 症状 | 原因 | 处理 |
| --- | --- | --- |
| Gradle 下载 distribution 报 `Connection refused` | Java URLConnection 不读 shell 的 `https_proxy` | 手动放入 wrapper 缓存并建 `.ok` 标记 |
| 依赖解析报 `Connect to 127.0.0.1:<port> failed` | 会话代理端口变化 | 更新用户级 `gradle.properties` 两处 `proxyPort` |
| 部分依赖走不到镜像 | 仓库声明在 `buildscript.repositories` | 用 `aliyun-prepend.gradle` 前置镜像 |
| `Cannot find a Java installation matching {languageVersion=17}` | 只有 JDK 21 | 安装 JDK 17 并注册 `org.gradle.java.installations.paths` |
| release 构建缺签名配置 | 无 `android/keystore.properties` | 按 §4 创建，注意 `storeFile` 相对 app 模块 |
| `Unable to load script` | debug 包未内置 bundle 且 Metro 未连上 | 启动 `npm start` + `adb reverse` 后重启 App |
| Metro 报 `Cannot find module .../cli-debugger-ui/build/middleware` | `npm ci` 被删除保护打断，文件残留为 `.DELETE.xxx` | 还原残留文件，或重装依赖后 `npm rebuild` |
| 安装 APK 报 `StorageManagerService` 空指针 | 模拟器刚开机，存储服务未就绪 | 等 `sys.boot_completed=1` 后重试 |
| 无源时反复 `Api is not found`、loading 卡住 | 未配置自定义源，重试循环 | 属预期行为；配置源或 force-stop 重启打断 |

---

## 9. 验证清单

环境就绪的完整判据：

- [ ] `npm run lint` 无 error（仓库现有 2 个 error 属原始源码遗留，按 diff 纪律不改）
- [ ] `npm run build-test` 通过，临时产物已清理
- [ ] `./gradlew :app:signingReport` 显示正确的 release 签名指纹
- [ ] `./gradlew assembleDebug -PreactNativeArchitectures=x86_64` BUILD SUCCESSFUL
- [ ] `K70_API36` 启动，`adb reverse tcp:8081 tcp:8081` 成功
- [ ] App 冷启动进入主界面，无 `Unable to load script`
- [ ] 三个启动弹窗可处理，首页 / 歌单详情 / 侧边栏导航正常
- [ ] HyperOS 强相关功能已在真机访问调试下走查
