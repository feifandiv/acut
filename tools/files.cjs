// Explicit first-party runtime inventory, shared by packaging and source export.
const under = (dir, names) =>
  names
    .trim()
    .split(/\s+/)
    .map((name) => `${dir}/${name}`)
const runtime = [
  'package.json',
  'cli.cjs',
  'mcp.cjs',
  'LICENSE',
  'THIRD_PARTY_NOTICES.md',
  ...under(
    'licenses',
    `Electron-LICENSE Feather-MIT.txt GPL-2.0.txt LGPL-2.1.txt runtime.txt Node-LICENSE
    imageio-ffmpeg-BSD.txt libass-0.17.1.txt fribidi-1.0.13.txt harfbuzz-9.0.0.txt
    libvpx-1.14.0.txt libvpx-patents-1.14.0.txt`,
  ),
  ...under(
    'desktop',
    `brand.svg cache-ipc.cjs cache.css cache.js captions.js compare.js connections.cjs
    contact.cjs desk104.css feedback-ipc.cjs feedback.css feedback.js handoff.css handoff.js library.css
    library.js main.cjs preload.cjs public-links.cjs releases.js report.js review-actions.js review-hints.js
    review.css review.html review.js settings.js settings104.css viewer.js wechat.png worker.cjs`,
  ),
  ...under('desktop/demo', 'guide.mp4 step1.jpg step2.jpg step3.jpg step4.jpg overview.jpg overview.mp4'),
  ...under(
    'engine',
    `annotations.cjs cache.cjs catalog.cjs checks.cjs core.cjs external.cjs feedback.cjs
    format.cjs media.cjs playback.cjs relocated-assets.cjs render.cjs review-history.cjs review-location.cjs
    review-search.cjs review.cjs scene.cjs store.cjs subtitles.cjs`,
  ),
]
const allowed = new Set([
  '',
  '/',
  '/desktop',
  '/desktop/demo',
  '/engine',
  '/licenses',
  ...runtime.map((f) => '/' + f),
])
function ignore(file) {
  if (/^\/node_modules(?:\/|$)/.test(file))
    return /\/(?:\.bin|\.git|\.env[^/]*|\.npmrc|\.package-lock\.json)(?:\/|$)/.test(file)
  return !allowed.has(file)
}
module.exports = { runtime, ignore }
