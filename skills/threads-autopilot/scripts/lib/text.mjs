// Text features shared by voice stats, the post linter and the weekly report.
// Everything here is deterministic: no model calls, no network.

export const OPENING_TYPES = ['list', 'question', 'contrast', 'number', 'scene', 'statement']

export const OPENING_LABELS_ZH = {
  list: '清單預告',
  question: '提問',
  contrast: '反差',
  number: '數字',
  scene: '具體場景',
  statement: '一句結論',
}

export const OPENING_LABELS_EN = {
  list: 'list preview',
  question: 'question',
  contrast: 'contrast',
  number: 'number',
  scene: 'concrete scene',
  statement: 'one-line claim',
}

const RE_EMOJI = /\p{Extended_Pictographic}/u
const RE_LINK = /https?:\/\/[^\s]+/g
const RE_HASHTAG = /(^|\s)#[^\s#]+/g
const RE_LIST_OPEN = /^\s*(\d+|[一二三四五六七八九十兩]+)\s*(個|件|種|招|步|點|條|句|本|家|款|道|項|類)|^\s*\d+\s+(things|ways|tips|steps|lessons|mistakes|reasons)\b/i
const RE_CONTRAST = /不是.{0,24}(而是|是)|以為|沒想到|其實|反而|\bnot\b.{0,40}\bbut\b|\bactually\b|turns out/i
const RE_SCENE = /^\s*(今天|昨天|昨晚|剛剛|剛才|早上|今早|上週|上個月|那天|有一次|前幾天|前陣子|去年|上禮拜|週末|yesterday|last (week|night|month|year)|this morning|the other day)/i
const RE_QUESTION_END = /[?？]\s*$/
// Tested against the last line only: a closing line that asks for likes, comments, shares or follows.
const RE_BAIT_END = /(留言告訴我|留言跟我說|留言分享|歡迎留言|你們覺得呢|你覺得呢|大家覺得呢|幫我們?按讚|按讚分享|記得按讚|追蹤我|分享給|tag\s*一個|tag\s*你的|let me know in the comments|comment below|what do you think\??\s*$|follow (me )?for more|smash that like)/i

export function charLen(text) {
  return Array.from(String(text || '')).length
}

export function firstLine(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  return lines[0] || ''
}

export function lastLine(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  return lines[lines.length - 1] || ''
}

// Classifies how a post opens. Order matters: the first match wins.
export function openingType(text) {
  const head = firstLine(text)
  if (!head) return 'statement'
  if (RE_LIST_OPEN.test(head)) return 'list'
  if (RE_QUESTION_END.test(head)) return 'question'
  if (RE_CONTRAST.test(head)) return 'contrast'
  if (RE_SCENE.test(head)) return 'scene'
  if (/\d/.test(head)) return 'number'
  return 'statement'
}

export function links(text) {
  return String(text || '').match(RE_LINK) || []
}

export function hashtags(text) {
  return (String(text || '').match(RE_HASHTAG) || []).map((s) => s.trim())
}

export function hasEmoji(text) {
  return RE_EMOJI.test(String(text || ''))
}

export function endsWithQuestion(text) {
  return RE_QUESTION_END.test(lastLine(text))
}

export function endsWithEngagementBait(text) {
  return RE_BAIT_END.test(lastLine(text))
}

export function lineCount(text) {
  return String(text || '').split(/\r?\n/).filter((l) => l.trim()).length
}

export function paragraphCount(text) {
  return String(text || '').split(/\r?\n\s*\r?\n/).filter((p) => p.trim()).length
}

export function features(text) {
  return {
    chars: charLen(text),
    lines: lineCount(text),
    paragraphs: paragraphCount(text),
    opening: openingType(text),
    emoji: hasEmoji(text),
    links: links(text).length,
    hashtags: hashtags(text).length,
    question_end: endsWithQuestion(text),
    bait_end: endsWithEngagementBait(text),
  }
}

export function median(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (!v.length) return null
  const mid = Math.floor(v.length / 2)
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
}

export function quantile(values, q) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (!v.length) return null
  const pos = (v.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return v[lo] + (v[hi] - v[lo]) * (pos - lo)
}

export function round(n, digits = 2) {
  if (n === null || n === undefined || !Number.isFinite(n)) return null
  const f = 10 ** digits
  return Math.round(n * f) / f
}

export function share(count, total) {
  return total ? round(count / total, 2) : 0
}

// Offset (minutes east of UTC) of an IANA time zone at a given instant.
export function tzOffsetMinutes(timeZone, date) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
  const parts = Object.fromEntries(dtf.formatToParts(date).map((p) => [p.type, p.value]))
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second)
  return Math.round((asUtc - date.getTime()) / 60000)
}

export function offsetString(minutes) {
  const sign = minutes < 0 ? '-' : '+'
  const abs = Math.abs(minutes)
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
}

// Local wall-clock parts of an instant in a time zone.
export function localParts(timeZone, date) {
  const off = tzOffsetMinutes(timeZone, date)
  const shifted = new Date(date.getTime() + off * 60000)
  return {
    date: shifted.toISOString().slice(0, 10),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
    offset: offsetString(off),
  }
}

// Builds an ISO 8601 string with offset for a local date and HH:MM in a time zone.
export function localIso(timeZone, ymd, hhmm) {
  const [y, m, d] = ymd.split('-').map(Number)
  const [hh, mm] = hhmm.split(':').map(Number)
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm))
  const off = tzOffsetMinutes(timeZone, guess)
  const instant = new Date(guess.getTime() - off * 60000)
  const off2 = tzOffsetMinutes(timeZone, instant)
  return `${ymd}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00${offsetString(off2)}`
}

export const WEEKDAYS_ZH = ['週日', '週一', '週二', '週三', '週四', '週五', '週六']
export const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
