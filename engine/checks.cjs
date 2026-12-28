const { hash, online } = require('./media.cjs')
const rules = {
  打字光标: ['键盘打字长音效2'],
  生长: ['卡通弹跳音'],
  向上露出: ['按钮'],
  逐字旋入: ['iPhone消息提示音'],
  向右划动: ['woosh'],
  缩小: ['综艺开头音效', '按钮'],
  日出: ['按空格键'],
  文字渐显: ['一滴水滴声'],
  星光闪闪: ['正确'],
  站起: ['鼠标单击'],
  向左露出: ['刷'],
  弹簧: ['嘟咚，提示音1'],
  吸入: ['啾'],
  空翻: ['嗖，咻'],
  向上弹入: ['咕啾'],
  胜者升起: ['颤抖'],
  急速入场: ['woosh'],
  叠影并入: ['正确'],
  光标打字: ['铅笔划线'],
  胶片切闪: ['快门声'],
  旧胶片: ['故障音'],
  翻页: ['翻书声'],
  '旧胶片 II': ['放映机放映'],
  上移: ['唰'],
}
const labels = {
  main: 'A-roll与片长',
  media: '素材在线',
  plan: '方案落实',
  pair: '固定配声',
  sync: '声画同步',
  orphan: '孤立音效',
  sub: '字幕与逐字稿',
  component: '自定义组件',
  repeat: '连续重复',
  design: '设计充分性',
}
const tracks = ['fx', 'sound', 'sub', 'broll', 'main', 'music']
const list = (s) => Object.values(s.clips).sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))
const length = (s) =>
  Math.max(
    0,
    ...list(s)
      .filter((c) => c.track === 'main')
      .map((c) => c.end),
  )
const names = (s, c) => (c.component ? s.bindings[c.component]?.names || [] : rules[c.effect] || [])
function check(s, strict = false) {
  const clips = list(s),
    total = length(s),
    issues = [],
    ledger = []
  const offline = Object.values(s.assets)
    .filter((a) => !online(a, strict))
    .map((a) => a.id)
  function issue(rule, c, message, level = 'error') {
    const id = c?.id || 'project',
      start = c?.start || 0,
      code = rule + '@' + id
    const signature = hash([
      code,
      c,
      message,
      s.plans[id],
      s.clips[id],
      s.clips[id + '.s'],
      rule === 'sub' ? [s.script, clips.filter((x) => x.track === 'sub')] : null,
    ])
    const waiver = s.waivers[code]
    issues.push({
      code,
      id,
      start,
      message,
      rule,
      level,
      signature,
      waiver: level === 'error' && waiver?.signature === signature ? waiver : null,
    })
  }
  let cursor = 0
  if (!total) issue('main', null, '需要一条A-roll轨道', 'fatal')
  for (const c of clips) {
    const a = s.assets[c.asset]
    if (c.track === 'main') {
      if (cursor !== c.start) issue('main', c, 'A-roll有空隙或重叠', 'fatal')
      cursor = c.end
    }
    if (c.end > total) issue('main', c, '片段越过片尾', 'fatal')
    if (['main', 'music', 'broll', 'sound'].includes(c.track)) {
      if (!a || offline.includes(c.asset))
        issue('media', c, a ? '素材离线 · ' + a.name : '缺少素材 · ' + (c.name || c.id), 'fatal')
      else if (
        a.duration != null &&
        c.track !== 'sound' &&
        c.offset + c.end - c.start > Math.ceil(a.duration * s.fps) + 1
      )
        issue('media', c, '素材长度不足', 'fatal')
    }
    if (c.track === 'fx') {
      if (c.component && (!s.components[c.component] || c.disabled)) issue('component', c, '组件已停用或缺失')
      const child = s.clips[c.id + '.s']
      if (c.sound) {
        const expected = names(s, c)
        if (
          !child ||
          !expected.includes(child.name) ||
          s.bindings[child.name]?.asset !== child.asset ||
          !child.asset
        )
          issue(
            'pair',
            c,
            '应配 ' +
              (expected.join(' 或 ') || '人工确认的声音') +
              '，当前 ' +
              (child?.asset ? child.name : '原款未连接'),
          )
        if (child && (child.start !== c.start || child.end !== c.end))
          issue('sync', c, '声音与动效未同起同止')
      }
    }
    if (c.track === 'sound' && c.parent && !s.clips[c.parent]?.sound)
      issue('orphan', c, '专属声音没有对应动效')
  }
  for (const p of Object.values(s.plans)) {
    const c = s.clips[p.id],
      sound = s.clips[p.id + '.s']
    const found = !!(
      c &&
      c.track === 'fx' &&
      !c.disabled &&
      c.text === p.text &&
      c.effect === p.effect &&
      !!c.sound === p.sound &&
      (!p.sound || sound?.asset)
    )
    ledger.push({ ...p, found })
    if (!found) issue('plan', p, (c ? '与方案不一致或缺声 · ' : '未找到 · ') + p.text)
  }
  const subs = clips.filter((c) => c.track === 'sub')
  const canonical = (t) => t.replace(/\s+/g, '')
  let idx = 0,
    bad = false,
    original = canonical(s.script)
  if (!original) issue('sub', null, '缺少独立逐字稿，无法核对')
  else {
    for (const c of subs) {
      const t = canonical(c.text)
      if (!original.startsWith(t, idx)) {
        issue('sub', c, '与逐字稿第 ' + (idx + 1) + ' 字起不符 · ' + original.slice(idx, idx + 18))
        bad = true
        break
      }
      idx += t.length
    }
    if (!bad && idx !== original.length)
      issue('sub', subs.at(-1), '逐字稿还有 ' + (original.length - idx) + ' 字未落实')
  }
  for (const track of ['fx', 'sound']) {
    let prev
    for (const c of clips.filter((x) => x.track === track)) {
      const name = c.effect || c.name
      if (prev && name === prev) issue('repeat', c, '连续使用 ' + name, 'review')
      prev = name
    }
  }
  issue('design', null, '共 ' + ledger.length + ' 项设计，请另行复核表达与后半段节奏', 'review')
  return {
    issues,
    ledger,
    offline,
    total,
    blocked: issues.filter((i) => i.level !== 'review' && !i.waiver).length,
    passed: ledger.filter((x) => x.found).length,
  }
}
module.exports = { labels, rules, tracks, list, length, names, check }
