// Public information only. Leave the URL empty for a local-only build.
// The HTTPS receiver owns the private table credentials, access controls and
// rate limits. It must deduplicate Idempotency-Key and only respond with
// {id: '...'} after saving a record with server time and initial status.
module.exports = Object.freeze({
  author: '非凡',
  emails: ['feifan8@agent.qq.com', 'feifan4589@163.com'],
  qr: 'wechat.png',
  endpoint: '',
})
