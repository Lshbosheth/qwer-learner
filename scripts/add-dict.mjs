#!/usr/bin/env node

/**
 * 通用词库导入脚本：一条命令完成 校验 / 去重 / 写词表 / 注册到 dictionary.ts
 *
 * 用法：
 *   node scripts/add-dict.mjs <words.json> --id <id> --name <名称> [选项]
 *   node scripts/add-dict.mjs --file <words.json> [选项]
 *
 * 输入文件可以是：
 *   1) 词条数组：[{ "name": "...", "trans": ["..."], "usphone": "...", ... }, ...]
 *   2) 带元信息的对象：
 *      {
 *        "id": "my_dict",
 *        "name": "我的词库",
 *        "description": "词库描述",
 *        "category": "自定义",
 *        "tags": ["自定义"],
 *        "language": "en",
 *        "languageCategory": "en",
 *        "words": [ ...词条数组... ]
 *      }
 *   命令行参数会覆盖输入文件里的同名元信息。
 *
 * 选项：
 *   --id <id>                 词库唯一 id
 *   --slug <文件名>            词表文件名（不含 .json，默认同 id）
 *   --name <名称>             展示名
 *   --description, --desc <描述>  描述（默认取 name）
 *   --category <分类>         分类（默认「自定义」）
 *   --tags <a,b>              标签，逗号分隔（默认 []）
 *   --language <en|ja|...>    单词语言（默认 en）
 *   --lang-cat, --language-category <en|ja|de|code|kk|id|ai>  界面语言分类
 *   --phonetic                给缺少音标的词条自动查询有道音标（较慢）
 *   --force                   覆盖不是由本脚本登记的同名文件
 *   --dry-run                 只校验并打印结果，不写文件
 *
 * 词条字段：
 *   name（必填）、trans（必填，字符串数组；单个字符串会自动包成数组）
 *   可选：usphone、ukphone、notation、speakAs、example、exampleTrans
 *
 * 重复执行同一 id 会更新该词库（覆盖 public/dicts/<id>.json 并更新注册块）。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const DICTS_DIR = join(ROOT, 'public', 'dicts')
const REGISTRY = join(ROOT, 'src', 'resources', 'dictionary.ts')

const START = '// add-dict:start'
const END = '// add-dict:end'
const OPTIONAL_WORD_FIELDS = ['usphone', 'ukphone', 'notation', 'speakAs', 'example', 'exampleTrans']
const LANGUAGES = ['en', 'romaji', 'zh', 'ja', 'code', 'de', 'kk', 'hapin', 'id']
const LANGUAGE_CATEGORIES = ['en', 'ja', 'de', 'code', 'kk', 'id', 'ai', 'sentence']
const PHONETIC_DELAY = 250

function fail(msg) {
  console.error(`\x1b[31m✗ ${msg}\x1b[0m`)
  process.exitCode = 1
}

function ok(msg) {
  console.log(`\x1b[32m✓ ${msg}\x1b[0m`)
}

function warn(msg) {
  console.warn(`\x1b[33m! ${msg}\x1b[0m`)
}

function usage() {
  console.log(`用法:
  node scripts/add-dict.mjs <words.json> --id <id> --name <名称> [--description 描述] \\
    [--category 分类] [--tags a,b] [--language en] [--language-category en] \\
    [--phonetic] [--force] [--dry-run]

输入文件可以是词条数组，也可以是带 id/name/words 等字段的对象。
同一 id 重复执行会更新词库；详细说明见脚本头部注释。`)
}

function parseArgs(argv) {
  const opts = {}
  const positional = []
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (!arg.startsWith('--')) {
      positional.push(arg)
      continue
    }
    const body = arg.slice(2)
    const eq = body.indexOf('=')
    if (eq !== -1) {
      opts[body.slice(0, eq)] = body.slice(eq + 1)
      continue
    }
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith('--')) {
      opts[body] = next
      i += 1
    } else {
      opts[body] = true
    }
  }
  return { opts, positional }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

async function fetchPhonetic(word) {
  const url = `https://dict.youdao.com/jsonapi?q=${encodeURIComponent(word)}`
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json()
  const w = data?.ec?.word?.[0]
  if (!w) return null
  const usphone = (w.usphone || '').toString().trim()
  const ukphone = (w.ukphone || '').toString().trim()
  return usphone || ukphone ? { usphone, ukphone } : null
}

async function fillPhonetics(words) {
  let added = 0
  let failed = 0
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]
    if (word.usphone && word.ukphone) continue
    try {
      const ph = await fetchPhonetic(word.name)
      if (ph) {
        if (!word.usphone && ph.usphone) word.usphone = ph.usphone
        if (!word.ukphone && ph.ukphone) word.ukphone = ph.ukphone
        added += 1
      }
    } catch {
      failed += 1
    }
    if (i < words.length - 1) await sleep(PHONETIC_DELAY)
  }
  ok(`音标补全：补齐 ${added} 条，查询失败 ${failed} 条`)
}

function normalizeWords(raw) {
  const errors = []
  const words = []
  const seen = new Map()
  const seenLower = new Map()

  if (!Array.isArray(raw)) {
    return { errors: ['words 必须是数组'], words }
  }

  raw.forEach((item, index) => {
    const where = `#${index + 1}`
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`${where}: 词条必须是对象`)
      return
    }
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    if (!name) {
      errors.push(`${where}: 缺少非空 name`)
      return
    }
    let trans = item.trans
    if (typeof trans === 'string') trans = [trans]
    if (!Array.isArray(trans) || trans.length === 0 || trans.some((t) => typeof t !== 'string' || !t.trim())) {
      errors.push(`${where} (${name}): trans 必须是非空字符串数组`)
      return
    }
    const word = { name, trans: trans.map((t) => t.trim()) }
    let fieldError = false
    for (const field of OPTIONAL_WORD_FIELDS) {
      if (item[field] === undefined) continue
      if (typeof item[field] !== 'string') {
        errors.push(`${where} (${name}): ${field} 必须是字符串`)
        fieldError = true
        continue
      }
      const value = item[field].trim()
      if (value) word[field] = value
    }
    if (fieldError) return

    if (seen.has(name)) {
      warn(`${where} (${name}): 与 #${seen.get(name) + 1} 重复，已跳过`)
      return
    }
    const lower = name.toLowerCase()
    if (seenLower.has(lower)) {
      warn(`${where} (${name}): 与 #${seenLower.get(lower) + 1} 仅大小写不同，已保留（请确认是否重复）`)
    }
    seen.set(name, index)
    if (!seenLower.has(lower)) seenLower.set(lower, index)
    words.push(word)
  })

  return { errors, words }
}

function tsString(value) {
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, '\\n')}'`
}

function buildEntryText(entry) {
  const lines = [
    '  {',
    `    id: ${tsString(entry.id)},`,
    `    name: ${tsString(entry.name)},`,
    `    description: ${tsString(entry.description)},`,
    `    category: ${tsString(entry.category)},`,
    `    tags: [${entry.tags.map(tsString).join(', ')}],`,
    `    url: ${tsString(entry.url)},`,
    `    length: ${entry.length},`,
    `    language: ${tsString(entry.language)},`,
    `    languageCategory: ${tsString(entry.languageCategory)},`,
  ]
  if (entry.chapterLabels?.length) {
    lines.push(`    chapterLabels: [${entry.chapterLabels.map(tsString).join(', ')}],`)
  }
  if (entry.defaultPronIndex !== undefined) {
    lines.push(`    defaultPronIndex: ${Number(entry.defaultPronIndex)},`)
  }
  lines.push('  },')
  return lines.join('\n')
}

function extractBlock(content) {
  const start = content.indexOf(START)
  const end = content.indexOf(END)
  if (start === -1 || end === -1 || end < start) {
    throw new Error('未在 dictionary.ts 找到 add-dict 标记块，请先初始化 customDicts')
  }
  const assign = content.indexOf('= [', start)
  const open = assign === -1 ? -1 : assign + 2
  const close = open === -1 ? -1 : content.lastIndexOf(']', end)
  if (open === -1 || close === -1 || close > end) {
    throw new Error('add-dict 标记块格式异常')
  }
  return { start, end, open, close, body: content.slice(open + 1, close) }
}

function parseEntries(body) {
  const entries = []
  const re = /(?:^|\n)(  \{\n    id: '[^']+',[\s\S]*?\n  \},)/g
  let match
  while ((match = re.exec(body))) {
    const idMatch = match[1].match(/id: '([^']+)',/)
    entries.push({ id: idMatch ? idMatch[1] : '', text: match[1] })
  }
  return entries
}

function findIdOutside(content, id, block) {
  const outside = content.slice(0, block.start) + content.slice(block.end + END.length)
  return outside.includes(`id: '${id}'`)
}

async function main() {
  const { opts, positional } = parseArgs(process.argv.slice(2))
  if (opts.help || opts.h || (positional.length === 0 && !opts.file && !opts.input)) {
    usage()
    return
  }

  const filePath = opts.file || opts.input || positional[0]
  if (!filePath) {
    fail('缺少输入文件（单词 JSON）')
    return
  }
  const absInput = resolve(filePath)
  if (!existsSync(absInput)) {
    fail(`找不到输入文件: ${absInput}`)
    return
  }

  let input
  try {
    input = JSON.parse(readFileSync(absInput, 'utf-8'))
  } catch (e) {
    fail(`输入文件不是合法 JSON: ${e.message}`)
    return
  }

  const meta = {}
  let rawWords
  if (Array.isArray(input)) {
    rawWords = input
  } else if (input && typeof input === 'object') {
    rawWords = input.words
    for (const key of [
      'id',
      'slug',
      'name',
      'description',
      'category',
      'tags',
      'language',
      'languageCategory',
      'chapterLabels',
      'defaultPronIndex',
    ]) {
      if (input[key] !== undefined) meta[key] = input[key]
    }
  } else {
    fail('输入文件必须是词条数组或包含 words 的对象')
    return
  }

  const pick = (...keys) => {
    for (const key of keys) {
      if (opts[key] !== undefined && opts[key] !== true) return opts[key]
    }
    return undefined
  }

  const id = String(pick('id') ?? meta.id ?? '')
  const slug = String(pick('slug', 'file-name') ?? meta.slug ?? id)
  const name = String(pick('name') ?? meta.name ?? '')
  const description = String(pick('description', 'desc') ?? meta.description ?? name)
  const category = String(pick('category') ?? meta.category ?? '自定义')
  const language = String(pick('language') ?? meta.language ?? 'en')
  const languageCategory = String(
    pick('lang-cat', 'language-category') ?? meta.languageCategory ?? (LANGUAGE_CATEGORIES.includes(language) ? language : 'en'),
  )

  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) {
    fail('id 只能包含字母、数字、下划线和连字符，且不能以符号开头')
    return
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(slug)) {
    fail('slug 只能包含字母、数字、下划线和连字符，且不能以符号开头')
    return
  }
  if (!name.trim()) {
    fail('缺少词库名称（--name 或输入文件里的 name）')
    return
  }
  if (!LANGUAGES.includes(language)) {
    fail(`language 无效: ${language}（可选: ${LANGUAGES.join(', ')}）`)
    return
  }
  if (!LANGUAGE_CATEGORIES.includes(languageCategory)) {
    fail(`languageCategory 无效: ${languageCategory}（可选: ${LANGUAGE_CATEGORIES.join(', ')}）`)
    return
  }

  let tags = pick('tags') ?? meta.tags ?? []
  if (typeof tags === 'string')
    tags = tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
  if (!Array.isArray(tags) || tags.some((t) => typeof t !== 'string')) {
    fail('tags 必须是字符串数组或逗号分隔的字符串')
    return
  }
  tags = tags.map((t) => t.trim()).filter(Boolean)

  const chapterLabels = meta.chapterLabels
  if (chapterLabels !== undefined) {
    if (!Array.isArray(chapterLabels) || chapterLabels.some((x) => typeof x !== 'string')) {
      fail('chapterLabels 必须是字符串数组')
      return
    }
  }

  const { errors, words } = normalizeWords(rawWords)
  if (errors.length > 0) {
    for (const err of errors) fail(err)
    fail(`共有 ${errors.length} 处词条格式错误，未写入任何文件`)
    return
  }
  if (words.length === 0) {
    fail('词条列表为空')
    return
  }

  if (opts.phonetic) {
    await fillPhonetics(words)
  }

  const registryContent = existsSync(REGISTRY) ? readFileSync(REGISTRY, 'utf-8') : ''
  if (!registryContent) {
    fail(`找不到注册文件: ${REGISTRY}`)
    return
  }
  let block
  try {
    block = extractBlock(registryContent)
  } catch (e) {
    fail(e.message)
    return
  }
  if (findIdOutside(registryContent, id, block)) {
    fail(`id "${id}" 已被 dictionary.ts 里其他词库占用`)
    return
  }

  const dictFile = join(DICTS_DIR, `${slug}.json`)
  const existingEntries = parseEntries(block.body)
  const updating = existingEntries.some((e) => e.id === id)
  if (existsSync(dictFile) && !updating && !opts.force) {
    fail(`${slug}.json 已存在且不是由本脚本登记的词库；确认要覆盖请加 --force`)
    return
  }

  const entry = {
    id,
    name: name.trim(),
    description: description.trim() || name.trim(),
    category: category.trim() || '自定义',
    tags,
    url: `/dicts/${slug}.json`,
    length: words.length,
    language,
    languageCategory,
    ...(chapterLabels ? { chapterLabels } : {}),
    ...(meta.defaultPronIndex !== undefined ? { defaultPronIndex: meta.defaultPronIndex } : {}),
  }

  const entryText = buildEntryText(entry)
  const kept = existingEntries.filter((e) => e.id !== id).map((e) => e.text)
  kept.push(entryText)
  const bodyText = kept.length ? '\n' + kept.join('\n') + '\n' : ''
  const newBlock = `${START}\nconst customDicts: DictionaryResource[] = [${bodyText}]\n${END}`
  const newRegistry = registryContent.slice(0, block.start) + newBlock + registryContent.slice(block.end + END.length)

  const dictJson = JSON.stringify(words, null, 2) + '\n'

  if (opts['dry-run']) {
    ok(`校验通过：${words.length} 词${updating ? '（将更新已有词库）' : ''}`)
    console.log('\n将写入 public/dicts/' + slug + '.json，前 2 条预览:')
    console.log(JSON.stringify(words.slice(0, 2), null, 2))
    console.log('\n将注册到 src/resources/dictionary.ts:\n' + entryText)
    return
  }

  writeFileSync(dictFile, dictJson, 'utf-8')
  writeFileSync(REGISTRY, newRegistry, 'utf-8')
  ok(`${updating ? '已更新' : '已写入'}词库 public/dicts/${slug}.json（${words.length} 词）`)
  ok(`已${updating ? '更新' : '写入'}注册：src/resources/dictionary.ts（id: ${id}）`)
  console.log('下一步建议：node scripts/ai-daily.mjs validate 或 yarn test / yarn build 后提交。')
}

main().catch((e) => {
  fail(e?.message || String(e))
})
