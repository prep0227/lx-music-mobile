/**
 * 推荐链路纯函数的单元测试。
 * 直接用项目已有的 typescript 转译 src/utils/aiScore.ts，
 * 不引入新的测试框架或依赖。运行：npm test
 */
const { test } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')
const ts = require('typescript')

const sourcePath = path.join(__dirname, '..', 'src', 'utils', 'aiScore.ts')
const source = fs.readFileSync(sourcePath, 'utf8')
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText

const sandbox = { exports: {} }
// eslint-disable-next-line no-new-func
new Function('exports', 'module', 'require', output)(sandbox.exports, sandbox, require)
const {
  nameKey,
  parseInterval,
  isDurationUsable,
  scoreCandidate,
  normalizeText,
  REJECT_PATTERN,
} = sandbox.exports

test('nameKey 折叠同名不同版本', () => {
  assert.strictEqual(nameKey('小幸运 (Live)'), nameKey('小幸运'))
  assert.strictEqual(nameKey('小幸运（Live）'), nameKey('小幸运'))
  assert.strictEqual(nameKey('夜空中最亮的星【Live】'), nameKey('夜空中最亮的星'))
  assert.strictEqual(nameKey('Hello (Remix)'), nameKey('hello'))
})

test('nameKey 不会把不同歌名折叠到一起', () => {
  assert.notStrictEqual(nameKey('后来'), nameKey('后来者'))
  assert.notStrictEqual(nameKey('安静'), nameKey('安静地'))
})

test('normalizeText 去掉标点与大小写', () => {
  assert.strictEqual(normalizeText('Hello, World!'), 'helloworld')
  assert.strictEqual(normalizeText('慢 冷'), '慢冷')
})

test('parseInterval 支持常规与超长时长', () => {
  assert.strictEqual(parseInterval('04:12'), 252)
  assert.strictEqual(parseInterval('74:50'), 4490)
  assert.strictEqual(parseInterval('01:02:03'), 3723)
  assert.strictEqual(parseInterval(null), 0)
  assert.strictEqual(parseInterval(''), 0)
})

test('isDurationUsable 过滤片段与串烧', () => {
  assert.strictEqual(isDurationUsable(0), true, '时长缺失时放行，交给打分降权')
  assert.strictEqual(isDurationUsable(30), false, '过短视为片段')
  assert.strictEqual(isDurationUsable(4490), false, '74 分钟的串烧要剔除')
  assert.strictEqual(isDurationUsable(252), true)
  assert.strictEqual(isDurationUsable(900), true)
})

test('REJECT_PATTERN 命中非正片内容', () => {
  for (const name of ['晴天 伴奏', '小幸运 铃声', '岁月 串烧', '那些年 合集', 'Hello (Instrumental)']) {
    assert.ok(REJECT_PATTERN.test(name), name + ' 应被拒绝')
  }
  assert.ok(!REJECT_PATTERN.test('晴天'))
})

test('scoreCandidate：参照曲目命中会显著加分', () => {
  const base = {
    name: '慢冷',
    singer: '梁静茹',
    album: '慢冷',
    interval: '04:58',
    rank: 3,
    limit: 6,
    affinity: 0,
    queries: ['慢歌 抒情'],
  }
  const plain = scoreCandidate(base)
  const seed = scoreCandidate({ ...base, seedHit: true })
  assert.ok(seed - plain > 0.49, '参照曲目应加约 0.5 分')
})

test('scoreCandidate：音源排序越前分越高', () => {
  const base = {
    name: '后来',
    singer: '刘若英',
    album: '',
    interval: '04:40',
    limit: 6,
    affinity: 0,
    queries: ['抒情'],
  }
  assert.ok(scoreCandidate({ ...base, rank: 0 }) > scoreCandidate({ ...base, rank: 5 }))
})

test('scoreCandidate：歌手偏好参与加权但不越权', () => {
  const base = {
    name: '后来',
    singer: '刘若英',
    album: '',
    interval: '04:40',
    rank: 5,
    limit: 6,
    queries: [],
  }
  const low = scoreCandidate({ ...base, affinity: 0 })
  const high = scoreCandidate({ ...base, affinity: 1 })
  assert.ok(high > low)
  assert.ok(high - low <= 0.2001, '歌手偏好权重上限 0.2')
})

test('scoreCandidate：噪音词扣分', () => {
  const base = {
    name: '晴天',
    singer: '周杰伦',
    album: '',
    interval: '04:29',
    rank: 0,
    limit: 6,
    affinity: 0,
    queries: [],
  }
  const clean = scoreCandidate(base)
  const noisy = scoreCandidate({ ...base, name: '晴天 DJ版' })
  assert.ok(noisy < clean)
})

test('scoreCandidate：关键词覆盖率影响得分', () => {
  const base = {
    name: '慢慢喜欢你',
    singer: '莫文蔚',
    album: '',
    interval: '04:29',
    rank: 2,
    limit: 6,
    affinity: 0,
  }
  const hit = scoreCandidate({ ...base, queries: ['慢慢 喜欢'] })
  const miss = scoreCandidate({ ...base, queries: ['摇滚 重金属'] })
  assert.ok(hit > miss)
})
