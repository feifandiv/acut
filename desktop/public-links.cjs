// Only explicit clicks can open one of these fixed URLs. Never pass a URI
// supplied by a project, a feedback draft or a renderer to the OS.
const repo = 'https://github.com/feifandiv/acut'
const destinations = Object.freeze({
  home: 'https://feifan-life.cn/acut.html',
  source: repo,
  license: `${repo}/blob/main/LICENSE`,
  issues: `${repo}/issues`,
})
function url(key, published) {
  if (typeof key !== 'string' || !Object.hasOwn(destinations, key) || (key !== 'home' && !published))
    throw Error('这个入口尚未开放')
  return destinations[key]
}
module.exports = { url }
