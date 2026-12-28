const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { service } = require('../desktop/feedback-ipc.cjs')
const contact = require('../desktop/contact.cjs')
const environment = { version: require('../package.json').version, macOS: '15.1' }
const request = () => ({
  type: '遇到问题',
  summary: '内容',
  description: '问题详情',
  contact: '',
  requestId: randomUUID(),
  images: ['data:image/jpeg;base64,' + Buffer.from('mock exif').toString('base64')],
  filename: 'private',
  project: 'fixtures/private.acut',
  annotations: ['private'],
  version: 'private',
  macOS: 'private',
})
const nativeImage = {
  createFromBuffer: () => ({
    getSize: () => ({ width: 20, height: 30 }),
    isEmpty: () => false,
    toJPEG: () => Buffer.from('pixels'),
  }),
}
const endpoint = 'https://feedback.invalid/v1'
test('未配置接收端、非 HTTPS、含凭据或参数时只可本机反馈', async () => {
  assert.equal(contact.endpoint, '')
  let count = 0
  for (const url of [
    '',
    'http://feedback.invalid',
    'https://test:placeholder@feedback.invalid',
    endpoint + '?key=placeholder',
    'broken',
  ]) {
    const handle = service({ environment, endpoint: url, post: () => count++ })
    assert.equal((await handle('info')).enabled, false)
    await assert.rejects(handle('submit', request()), /未配置/)
  }
  assert.equal(count, 0)
})
test('仅提交用户字段和版本，重编码截图，不带路径、文件名与 EXIF；拒绝超额和异常参数', async () => {
  const sent = []
  const handle = service({
    endpoint,
    environment,
    nativeImage,
    post: async (url, options) => {
      sent.push({ url, options })
      return new Response(JSON.stringify({ id: 'AC-101', private: 'other' }), { status: 201 })
    },
  })
  assert.equal((await handle('info')).enabled, true)
  for (const bad of [
    { type: 'other' },
    { summary: '' },
    { description: 'x'.repeat(4001) },
    { images: new Array(10).fill('') },
    { images: ['file:///private'] },
    { contact: 'x'.repeat(121) },
    { requestId: 'invalid' },
  ])
    await assert.rejects(handle('submit', { ...request(), ...bad }))
  assert.equal(sent.length, 0)
  const form = request()
  assert.deepEqual(await handle('submit', form), { id: 'AC-101' })
  const { url, options } = sent[0]
  assert.equal(url.href, endpoint)
  assert.equal(options.redirect, 'error')
  assert.equal(options.headers['Idempotency-Key'], form.requestId)
  assert.deepEqual(JSON.parse(options.body), {
    ...environment,
    type: form.type,
    summary: form.summary,
    description: form.description,
    contact: '',
    images: ['data:image/jpeg;base64,' + Buffer.from('pixels').toString('base64')],
  })
})
test('无有效编号不报成功，重试沿用请求号，限制连续请求', async () => {
  const form = request()
  const responses = [
    new Response('{}'),
    new Response('{"id":"<fake>"}'),
    new Response('error', { status: 429 }),
    new Response('{"id":"ok"}'),
  ]
  const handle = service({
    endpoint,
    environment,
    nativeImage,
    post: async (_, options) => {
      assert.equal(form.requestId, options.headers['Idempotency-Key'])
      return responses.shift()
    },
  })
  for (let i = 0; i < 3; i++) await assert.rejects(handle('submit', form), /有效反馈编号/)
  assert.deepEqual(await handle('submit', form), { id: 'ok' })
  await assert.rejects(handle('submit', form), /太频繁/)
})
