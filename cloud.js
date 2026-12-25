/* Разница между двумя состояниями и её применение. Чистые функции: общие для сайта и тестов. */
(function (root) {
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const sorted = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));

  // Что изменилось в now по сравнению с base (то, что уже есть на сервере). null = удалить.
  function diff(now, base, limit = Infinity) {
    const ops = { days: {}, paid: {} }; let n = 0;
    for (const [part, a, b] of [['days', now.e, base.e], ['paid', now.paid, base.paid]])
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (n >= limit) break;
        const x = k in a ? a[k] : null, y = k in b ? b[k] : null;
        if (!same(x, y)) { ops[part][k] = x; n++; }
      }
    if (now.ready !== base.ready || !same(sorted(now.set), sorted(base.set))) { ops.profile = { set: now.set, ready: now.ready }; n++; }
    return n ? ops : null;
  }
  function apply(state, ops) {
    const s = { set: { ...state.set }, e: { ...state.e }, paid: { ...state.paid }, ready: state.ready };
    if (!ops) return s;
    for (const [src, dst] of [[ops.days, s.e], [ops.paid, s.paid]]) for (const k in src) if (src[k] === null) delete dst[k]; else dst[k] = src[k];
    if (ops.profile) { s.set = { ...ops.profile.set }; s.ready = ops.profile.ready; }
    return s;
  }
  const api = { diff, apply };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sync = api;
})(this);
