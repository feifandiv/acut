// A desktop review undo can only replay the annotation fields of a specific
// human revision. The user cannot use it to roll back an edit or Agent reply.
const { isDeepStrictEqual: equal } = require('node:util')
const { guard } = require('./media.cjs')
const store = require('./store.cjs')
function restore(db, head, q, human) {
  const { step, forward } = q
  guard(human && Number.isSafeInteger(step) && step > 1 && step <= head, '审阅步骤无效')
  const record = db.prepare('select author,note from versions where rev=?').get(step)
  guard(record?.author === 'human' && record.note.startsWith('审阅 · '), '仅允许撤回人工审阅')
  guard(
    !db
      .prepare(
        "select 1 from versions where rev>? and (author!='human' or (note not like '审阅 · %' and note not like '撤回 · %' and note not like '前进 · %')) limit 1",
      )
      .get(step),
    '已有外部或非审阅变更，请刷新工程',
  )
  const current = store.read(db, head)
  const expected = store.read(db, forward ? step - 1 : step)
  const desired = store.read(db, forward ? step : step - 1)
  guard(
    equal(current.annotations, expected.annotations) &&
      equal(current.sentProof || {}, expected.sentProof || {}) &&
      (current.reviewRound ?? 0) === (expected.reviewRound ?? 0),
    '审阅状态已变化，请刷新工程',
  )
  const next = {
    ...current,
    annotations: desired.annotations,
    sentProof: desired.sentProof || {},
    reviewRound: desired.reviewRound ?? 0,
  }
  store.save(
    db,
    head,
    current,
    next,
    'human',
    (forward ? '前进' : '撤回') + ' · ' + record.note.slice('审阅 · '.length),
  )
}
module.exports = { restore }
