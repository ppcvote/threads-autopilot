// Post linter. Errors block a post. Warnings are shown to the human.
// Sources for every rule are in references/threads-rules.md.

import {
  charLen, links, hashtags, openingType, endsWithEngagementBait, firstLine, OPENING_LABELS_ZH,
} from './text.mjs'
import { LIMITS } from './guard.mjs'

const RE_STOCK_SCENE = /^\s*(深秋|初秋|入秋|初冬|寒冬|盛夏|初夏|春日|午後|清晨的|夜深|在這個.{0,12}(時代|世代|年代)|隨著.{0,16}(發展|進步|普及|到來)|在快節奏|in today'?s (fast-paced|digital)|in the age of)/i
const RE_AI_TONE = /(總而言之|綜上所述|值得注意的是|不可否認|讓我們一起|在當今|不僅僅是|與其說|賦能|乾貨滿滿|in conclusion|it'?s worth noting|let'?s dive in|game[- ]changer|unlock the power)/i
const RE_MARKDOWN = /(\*\*[^*]+\*\*|^#{1,6}\s|^\s*[-*]\s\[.\])/m
// Arabic-digit number tokens with an optional unit. List markers at line start are skipped separately.
const RE_NUMBER = /\d[\d,]*(?:\.\d+)?\s*(?:%|％|萬|億|千|百|倍|成|元|塊|人|位|篇|則|天|週|周|個月|年|小時|分鐘|秒|次|家|間|k|K|m|M)?/g

function stripForNumbers(text) {
  return String(text)
    .replace(/https?:\/\/[^\s]+/g, ' ')
    .replace(/^\s*\d{1,2}\s*[.、)）]\s*/gm, ' ')
    .replace(/\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?/g, ' ')
    .replace(/\d{1,2}[:：]\d{2}/g, ' ')
    .replace(/\d{1,2}\s*月\s*\d{1,2}\s*[日號]/g, ' ')
}

function normNumber(tok) {
  return tok.replace(/[\s,]/g, '').replace('％', '%')
}

export function numbersIn(text) {
  return [...new Set((stripForNumbers(text).match(RE_NUMBER) || []).map(normNumber))]
}

// opts: { facts: string[], banned: string[], recentOpenings: string[], allowNumbers: string[] }
export function lintPost(text, opts = {}) {
  const errors = []
  const warnings = []
  const body = String(text || '')
  const chars = charLen(body.trim())
  const linkList = links(body)
  const tags = hashtags(body)
  const opening = openingType(body)

  if (!body.trim()) errors.push({ code: 'empty', message: '貼文是空的。' })

  if (chars > LIMITS.max_chars_per_post) {
    errors.push({ code: 'too_long', message: `${chars} 字，超過 Threads 單篇上限 ${LIMITS.max_chars_per_post} 字。超過會被拆成串文，請縮短或明講要寫成串文。` })
  }

  if (linkList.length > LIMITS.max_links_per_post) {
    errors.push({ code: 'too_many_links', message: `有 ${linkList.length} 個連結。Threads 官方 API 一篇超過 ${LIMITS.max_links_per_post} 個連結會發布失敗。` })
  }

  for (const phrase of opts.banned || []) {
    if (phrase && body.includes(phrase)) errors.push({ code: 'banned_phrase', message: `出現你的禁用詞「${phrase}」。` })
  }

  const found = numbersIn(body)
  if (found.length) {
    const facts = (opts.facts || []).map((f) => normNumber(String(f)))
    const allow = (opts.allowNumbers || []).map(normNumber)
    if (facts.length || allow.length) {
      const unsourced = found.filter((n) => {
        const bare = n.replace(/[^\d.%]/g, '')
        return !allow.includes(n) && !facts.some((f) => f.includes(n) || (bare && f.includes(bare)))
      })
      if (unsourced.length) {
        errors.push({ code: 'unsourced_number', message: `這些數字不在你的事實清單裡：${unsourced.join('、')}。數字只能用清單裡有的，沒有就拿掉或請你補進清單。`, numbers: unsourced })
      }
    } else {
      warnings.push({ code: 'numbers_unchecked', message: `貼文裡有數字（${found.join('、')}），但事實清單是空的，沒辦法核對。請你確認這些數字是真的。`, numbers: found })
    }
  }

  if (endsWithEngagementBait(body)) {
    warnings.push({ code: 'engagement_bait_ending', message: '結尾在索取互動。MindThread 平台數據裡這種結尾的 AI 稿觀看約 0.82 倍。改成在正文問一個具體、有答案的問題，或直接收尾。' })
  }

  if (RE_STOCK_SCENE.test(firstLine(body))) {
    warnings.push({ code: 'stock_scene_opening', message: '開頭是套路式的情境或時代感開場。MindThread 平台數據裡這類開頭的 AI 稿觀看約 0.80 倍。直接講重點或用你真的遇到的場景。' })
  }

  if (linkList.length > 0) {
    warnings.push({ code: 'external_link_in_body', message: `正文有 ${linkList.length} 個連結。MindThread 平台數據裡帶外部連結的貼文觀看約 0.75 倍。可以把連結放到自己貼文的第一則留言。` })
  }

  if (tags.length > 1) {
    warnings.push({ code: 'multiple_hashtags', message: `有 ${tags.length} 個主題標籤。Threads 一篇一個主題標籤就夠，數據上看不出多加有幫助。` })
  }

  if (RE_AI_TONE.test(body)) {
    warnings.push({ code: 'ai_tone', message: '有像總結報告的套話。換成你平常會講的話。' })
  }

  if (RE_MARKDOWN.test(body)) {
    warnings.push({ code: 'markdown', message: '有 Markdown 符號（粗體、標題）。Threads 是純文字，這些符號會原樣顯示。' })
  }

  const recent = opts.recentOpenings || []
  if (recent.length >= 2 && recent.slice(-2).every((o) => o === opening)) {
    warnings.push({ code: 'repeated_opening', message: `最近兩篇也是「${OPENING_LABELS_ZH[opening]}」開頭。同一種開頭一直出現，讀者容易滑走，換一種。` })
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    info: { chars, links: linkList.length, hashtags: tags.length, opening, opening_label: OPENING_LABELS_ZH[opening], numbers: found },
  }
}

// A "draft pack" is what the write mode hands back: three hooks of different
// types, the chosen one, and the full post.
export function checkDraftPack(pack, opts = {}) {
  const problems = []
  const hooks = pack?.hooks || []
  if (hooks.length !== 3) problems.push('要剛好 3 個開頭讓你挑。')
  const types = hooks.map((h) => h.type || openingType(h.text || ''))
  if (new Set(types).size !== types.length) problems.push('3 個開頭要是 3 種不同類型。')
  for (const [i, h] of hooks.entries()) {
    if (!h.text || !String(h.text).trim()) problems.push(`第 ${i + 1} 個開頭是空的。`)
    if (!h.why || !String(h.why).trim()) problems.push(`第 ${i + 1} 個開頭沒有說明對應語氣檔的哪個特徵。`)
  }
  let lint = null
  if (pack?.text) {
    lint = lintPost(pack.text, opts)
    if (!lint.ok) problems.push(...lint.errors.map((e) => e.message))
    if (pack.chosen !== undefined && hooks[pack.chosen] && !String(pack.text).trim().startsWith(String(hooks[pack.chosen].text).trim())) {
      problems.push('全文沒有用你挑的那個開頭起頭。')
    }
  } else {
    problems.push('沒有全文。')
  }
  return { ok: problems.length === 0, problems, lint }
}
