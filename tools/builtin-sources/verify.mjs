import fs from 'fs'
import path from 'path'
import vm from 'vm'
import crypto from 'crypto'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { fileURLToPath } from 'url'
const execFileP = promisify(execFile)

// 用 curl 发请求（自动走环境代理），返回 {statusCode, statusMessage, headers, body}
async function httpRequest(url, method, headers, body, timeoutMs) {
  const args = ['-s', '-i', '-X', (method || 'get').toUpperCase(), '--max-time', String(Math.ceil(timeoutMs / 1000))]
  for (const [k, v] of Object.entries(headers || {})) args.push('-H', `${k}: ${v}`)
  if (body && !['GET', 'HEAD'].includes((method || 'get').toUpperCase())) args.push('--data-binary', typeof body === 'string' ? body : JSON.stringify(body))
  args.push(url)
  const { stdout } = await execFileP('curl', args, { maxBuffer: 8 * 1024 * 1024, timeout: timeoutMs + 3000 })
  // 解析状态行 + headers + body
  const sep = stdout.indexOf('\r\n\r\n')
  const head = sep >= 0 ? stdout.slice(0, sep) : stdout
  const text = sep >= 0 ? stdout.slice(sep + 4) : ''
  const lines = head.split(/\r?\n/)
  const statusLine = lines[0] || ''
  const m = statusLine.match(/HTTP\/[\d.]+\s+(\d+)\s*(.*)/)
  const statusCode = m ? parseInt(m[1]) : 0
  const statusMessage = m ? m[2] : ''
  const respHeaders = {}
  for (const line of lines.slice(1)) {
    const idx = line.indexOf(':')
    if (idx > 0) respHeaders[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim()
  }
  let parsedBody
  try { parsedBody = JSON.parse(text) } catch { parsedBody = text }
  return { statusCode, statusMessage, headers: respHeaders, body: parsedBody }
}

const TOOL_DIR = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(TOOL_DIR, '../..')
const PRELOAD = fs.readFileSync(path.join(ROOT, 'android/app/src/main/assets/script/user-api-preload.js'), 'utf8')

// 解析参数：verify.mjs [indices] [--dir DIR]
const argv = process.argv.slice(2)
let srcDirArg = path.join(process.env.TEMP || process.env.TMP || '/tmp', 'lx_scripts_test')
const dirIdx = argv.indexOf('--dir')
if (dirIdx >= 0 && argv[dirIdx + 1]) srcDirArg = argv[dirIdx + 1]
const SRC_DIR = path.resolve(srcDirArg)
const manifest = JSON.parse(fs.readFileSync(path.join(SRC_DIR, 'manifest.json'), 'utf8'))

const TIMEOUT = 15000

function md5(s) { return crypto.createHash('md5').update(s).digest('hex') }
function aesEncrypt(b64, keyB64, ivB64, mode) {
  const data = Buffer.from(b64, 'base64')
  const key = Buffer.from(keyB64, 'base64')
  const iv = Buffer.from(ivB64, 'base64')
  const algo = mode.includes('CBC') ? 'aes-128-cbc' : 'aes-128-ecb'
  const cipher = crypto.createCipheriv(algo, key, iv)
  const enc = Buffer.concat([cipher.update(data), cipher.final()])
  return enc.toString('base64')
}
function rsaEncrypt(b64, keyBase64, padding) {
  const data = Buffer.from(b64, 'base64')
  const key = crypto.createPublicKey({ key: Buffer.from('-----BEGIN PUBLIC KEY-----\n' + keyBase64 + '\n-----END PUBLIC KEY-----'), format: 'pem' })
  const enc = crypto.publicEncrypt({ key, padding: crypto.constants.RSA_PKCS1_PADDING }, data)
  return enc.toString('base64')
}

async function testSource(item) {
  const script = fs.readFileSync(path.join(SRC_DIR, `src_${String(item.i).padStart(2, '0')}.js`), 'utf8')
  const result = { i: item.i, name: item.name, version: item.version, init: null, error: null, requests: [], sources: [] }

  let initResolve
  const initPromise = new Promise(r => { initResolve = r })
  let initDone = false
  const nativeCalls = []

  const context = {
    console: { log: () => {}, error: () => {}, warn: () => {} },
    Buffer, Uint8Array, ArrayBuffer, Math, JSON, Date, Promise, Error, RegExp, parseInt, parseFloat,
    encodeURIComponent, decodeURIComponent, isNaN, setTimeout: () => 0, clearTimeout: () => {},
    TextDecoder, TextEncoder,
    __lx_native_call__: null,
  }
  context.globalThis = context
  vm.createContext(context)

  // 原生函数：base64/md5/aes/rsa/set_timeout
  context.__lx_native_call__utils_str2b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64')
  context.__lx_native_call__utils_b642buf = (s) => JSON.stringify(Array.from(Buffer.from(String(s), 'base64')))
  context.__lx_native_call__utils_str2md5 = (s) => md5(s)
  context.__lx_native_call__utils_aes_encrypt = aesEncrypt
  context.__lx_native_call__utils_rsa_encrypt = rsaEncrypt
  context.__lx_native_call__set_timeout = (id, t) => {
    // 不真正定时，音源初始化一般不依赖
    return 0
  }

  const KEY = 'test-key'
  // 主原生调用入口
  context.__lx_native_call__ = async (key, action, dataStr) => {
    let data = null
    try { data = dataStr ? JSON.parse(dataStr) : null } catch { /* ignore */ }
    nativeCalls.push({ action })

    if (action === 'init') {
      initDone = true
      if (data && data.status && data.info && data.info.sources) {
        result.sources = Object.keys(data.info.sources)
      }
      result.init = data ? (data.status ? 'ok' : 'fail') : 'fail'
      if (data && data.errorMessage) result.error = data.errorMessage
      initResolve(result.init)
      return
    }
    if (action === 'showUpdateAlert') return
    if (action === 'cancelRequest') return
    if (action === 'request') {
      // 真实发网络请求
      const { requestKey, url, options = {} } = data
      result.requests.push({ url, method: options.method || 'get' })
      let resp
      try {
        const headers = {}
        if (options.headers) for (const [k, v] of Object.entries(options.headers)) headers[k] = String(v)
        resp = await httpRequest(url, options.method || 'get', headers, options.body, TIMEOUT)
        result.requests[result.requests.length - 1].status = resp.statusCode
        if (resp.statusCode < 200 || resp.statusCode >= 400) {
          result.requests[result.requests.length - 1].error = `HTTP ${resp.statusCode}`
        }
      } catch (e) {
        resp = null
        result.requests[result.requests.length - 1].error = e.message
      }
      // 回传给 JS：走 __lx_native__(key,'response', json)
      try {
        const ret = context.__lx_native__(KEY, 'response', JSON.stringify({ requestKey, error: resp ? null : 'request failed', response: resp }))
        if (ret && typeof ret.catch === 'function') ret.catch(() => {})
      } catch { /* ignore */ }
      return
    }
  }

  try {
    // 加载 preload 并 setup
    vm.runInContext(PRELOAD, context, { timeout: 10000 })
    if (typeof context.lx_setup !== 'function') throw new Error('lx_setup missing')
    context.lx_setup(KEY, item.id || `builtin_${item.i}`, item.name, item.description || '', item.version || '', item.author || '', item.homepage || '', script)
    // 执行音源脚本
    vm.runInContext(script, context, { timeout: 15000 })
    // 等待 init（最多 TIMEOUT）
    await Promise.race([initPromise, new Promise(r => setTimeout(r, TIMEOUT))])
    if (!initDone) {
      result.init = result.init || 'timeout'
      result.error = result.error || 'no init event (timeout)'
    }
  } catch (e) {
    result.error = result.error || e.message
    result.init = result.init || 'error'
  }
  return result
}

process.on('unhandledRejection', () => {})
process.on('uncaughtException', (e) => { console.log('  [unhandled]', (e && e.message || String(e)).slice(0, 80)) })

const idxArg = argv.find(a => /^[0-9,]+$/.test(a))
const only = idxArg ? idxArg.split(',').filter(Boolean).map(Number) : null
const targets = only ? manifest.filter(x => only.includes(x.i)) : manifest
for (const item of targets) {
  const r = await testSource(item)
  const reqs = r.requests.map(q => `${q.method.toUpperCase()} ${q.url.slice(0, 60)}${q.error ? ' [ERR:' + q.error.slice(0, 30) + ']' : ''}`).join(' | ')
  console.log(`[${String(r.i).padStart(2)}] ${r.name} v${r.version} => init=${r.init} sources=[${r.sources.join(',')}] err=${(r.error || '').slice(0, 60)}`)
  if (reqs) console.log(`      req: ${reqs}`)
}
