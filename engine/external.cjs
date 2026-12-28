const { z } = require('zod')
const { version } = require('../package.json')
const { sizes, rates } = require('./format.cjs')
const format = {
  ratio: z.enum(Object.keys(sizes)).optional(),
  width: z.int().positive().optional(),
  height: z.int().positive().optional(),
  fps: z.union(rates.map((n) => z.literal(n))).optional(),
}
const string = z.string().min(1),
  file = string.regex(/^\//, '请提供本机绝对路径')
const project = file.regex(/\.acut$/, '工程须以 .acut 结尾')
const id = string.max(96),
  frame = z.int().nonnegative(),
  base = z.int().positive().describe('最新工程修订号，过期时请重新读取'),
  rev = base.optional()
const data = z.strictObject({
  track: z.enum(['fx', 'sound', 'sub', 'broll', 'main', 'music']),
  lane: z.int().min(1).max(128).optional().describe('同类轨道层号，1 为底层，main 只允许 1'),
  start: frame,
  end: frame,
  offset: frame.optional(),
  asset: id.optional(),
  text: string.optional(),
  effect: string.optional(),
  voice: string.nullable().optional(),
  sound: z.boolean().optional(),
  component: id.optional(),
  params: z.record(string, z.number()).optional(),
  disabled: z.boolean().optional(),
  volume: z.number().optional(),
  dx: z.number().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
  size: z.number().optional(),
  name: string.optional(),
})
const op = (name, fields) => z.strictObject({ op: z.literal(name), ...fields })
const edit = z.discriminatedUnion('op', [
  op('asset', { id, file, source: string.optional(), relink: z.boolean().optional() }),
  op('component', {
    spec: z.strictObject({
      name: string,
      version: z.union([string, z.number()]),
      params: z
        .record(string, z.strictObject({ min: z.number(), max: z.number(), default: z.number() }))
        .optional(),
      layers: z.array(z.record(string, z.json())).min(1).max(24),
    }),
  }),
  op('script', { text: z.string() }),
  op('plan', { id, text: string, effect: string, start: frame, sound: z.boolean() }),
  op('add', { id, data }),
  op('edit', { id, data: data.partial() }),
  op('split', { id, frame, next: id }),
  op('delete', { id }),
  op('respond', {
    id,
    frame: frame.optional(),
    endFrame: frame.optional(),
    locationReason: string.optional().describe('复核位置发生变化的原因'),
    clarify: z.boolean().optional().describe('需要补充信息时为 true，不计入待复核'),
    response: string.describe('修改说明，转待确认，不能替用户解决'),
  }),
])
const approval = z.discriminatedUnion('op', [
  op('format', {
    ...format,
    confirmFrom: format.fps.describe('已有片段改帧率须填原 fps，人工同意后按时间换算'),
  }),
  ...['lock', 'unlock', 'accept', 'reject'].map((name) => op(name, { id })),
  op('waive', { code: string, reason: string }),
  op('bind', { name: string, asset: id, evidence: string, component: id.optional() }),
])
const output = file.describe('未占用的 MP4 路径')
const submission = {
  noSubtitles: z.boolean().optional().describe('仅限确无字幕稿，必须提供 mediaSha。跳过自动匹配，仍可手动导入或同版补交'),
  attachSubtitles: z.boolean().optional().describe('仅为当前缺稿成片补交字幕，不换版。须同时提供 base、mediaSha、subtitles，不可带回执'),
  mediaSha: string
    .regex(/^[0-9a-f]{64}$/)
    .optional()
    .describe('本版成片 SHA-256，与字幕对应的已验收视频指纹'),
  manifest: file.optional().describe('本片 asset_usage.json 的位置，只校验成片指纹并提取字幕时间稿'),
  subtitles: z
    .union([file, z.array(z.strictObject({ text: string, at: frame, end: frame })).min(1)])
    .optional()
    .describe('本版实际使用的 subtitle_alignment.json 或 SRT/VTT 绝对路径，或含起止帧的正文数组（不含尾帧）'),
  replies: z
    .array(
      z.strictObject({
        id,
        frame: frame.optional(),
        endFrame: frame.optional(),
        response: string,
        locationReason: string.optional(),
        clarify: z.boolean().optional(),
      }),
    )
    .optional()
    .describe('新版逐条提交旧批注 ID、当前复核帧、修改内容及位置变化原因，无法定位请用 clarify 明说'),
  movie: file,
  requestId: string.trim().min(1).max(128),
  name: string.trim().min(1).max(120).optional(),
  base: base.optional(),
}
const actions = {
  submit_review: [
    '提交已保存的本机成片。project 为建议的新 .acut 路径，同名自动区分。传 base 则为该修订的独立成片工程追加新版。重试须用同一个 requestId 与参数。有字幕必须带本版 subtitles 或 manifest，检查回执的 subtitleCount，缺稿请明确反馈。交新版时以 replies 逐条说明改动与复核位置。完成后报告总数与标题，不自动打开任何工程。',
    {
      ...submission,
      also: z
        .array(z.strictObject({ project, ...submission }))
        .optional()
        .describe('同一批的其余成片，逐条独立回执，不打开窗口'),
    },
  ],
  create: [
    '新建本地工程，默认 16:9、1920×1080、25 fps，可只指定画幅',
    { name: string.optional(), ...format },
  ],
  head: ['获取最新工程修订号', {}],
  annotations: [
    '按帧读取批注 text、图形、状态和来源修订。坐标以左上角为原点，宽高归一为 1。修改后在 apply 中追加 respond。',
    {
      rev,
      id: id.optional(),
      status: z.enum(['open', 'sent', 'review', 'resolved', 'ask', 'back']).optional(),
      offset: frame.optional(),
      limit: z.int().min(1).max(500).optional(),
    },
  ],
  show: ['读取工程画幅、帧率、可选预设 formats、时间线、方案、版本、锁、候选、检查与配对', { rev }],
  select: ['读取选中片段、配对和方案', { id, rev }],
  check: ['按原片指纹核对素材并运行完整检查', { rev }],
  apply: [
    '原子提交一批编辑。帧区间左闭右开，冲突整批保留为候选，查看 state.offers。',
    { base, note: string.optional(), ops: z.array(edit).min(1) },
  ],
  propose: ['将人工操作提交到工程历史，等人确认。无权直接执行。', { base, note: string, request: approval }],
  undo: ['撤销可撤销的 AI 编辑', { base }],
  redo: ['重做可恢复的 AI 编辑', { base }],
  preview: ['生成播放位置的本机代理片段，返回路径和帧范围', { frame, rev }],
  draft: ['生成草稿预览，允许未通过检查', { output, rev }],
  export: ['正式导出当前版本，必须通过硬性检查', { output, rev }],
  jobs: ['查看近期渲染任务状态', {}],
  pause: ['请求在段间暂停任务', { job: id }],
}
const catalog = Object.entries(actions).map(([action, [description, fields]]) => {
  const schema = z.strictObject({ project, ...fields })
  const { $schema, ...inputSchema } = z.toJSONSchema(schema, { target: 'draft-7', io: 'input' })
  return { action, schema, tool: { name: 'acut_' + action, description, inputSchema } }
})
const tools = catalog.map((c) => c.tool)
function parse(action, input) {
  const entry = catalog.find((e) => e.action === action)
  if (!entry) throw Error('未知命令 ' + action)
  const parsed = entry.schema.safeParse(input)
  if (!parsed.success)
    throw Error(
      action +
        ' 参数错误 · ' +
        parsed.error.issues
          .slice(0, 4)
          .map((i) => i.path.join('.') + ' ' + i.message)
          .join(' / '),
    )
  const { project, ...args } = parsed.data
  return { file: project, q: { ...args, action } }
}
module.exports = { version, tools, parse }
