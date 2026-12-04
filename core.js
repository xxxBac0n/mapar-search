/* Core: turn PDF text into passages, index them, search them. Shared by the app and the test script. */
(function (root) {
  const STOP = new Set(('a au aux avec ce ces cet cette dans de des du elle en et eux il ils je la le les leur leurs lui ma mais me meme mes moi mon ne nos notre nous on ou par pas pour qu que qui sa se ses son sur ta te tes toi ton tu un une vos votre vous c d j l m n s t y ete etre est sont sera peut doit faut avoir fait comme plus moins tres tout tous toute toutes si sans entre apres avant chez lors cas ainsi alors donc car bien aussi selon sous vers ' +
    'quel quelle quels quelles comment pourquoi quand combien quoi lequel laquelle faire fais dois quelle quoi est-ce ' +
    'the of and or to in on for with what which how when why is are a an do does should can it this that be at by from').split(/\s+/));

  function fold(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae'); }
  function stem(w) {
    if (/^\d/.test(w)) return w;
    if (w.length > 5) w = w.replace(/(ements|ement|ations|ation|iques|ique|ites|ite|eurs|euse|eux|ees|ee|es|s|x)$/, '');
    else if (w.length > 3) w = w.replace(/[sx]$/, '');
    return w;
  }
  function tokens(s) {
    const out = [];
    for (const w of fold(s).split(/[^a-z0-9]+/)) {
      if (!w || STOP.has(w)) continue;
      if (w.length < 2 && !/\d/.test(w)) continue;
      out.push(stem(w));
    }
    return out;
  }
  function isCaps(l) {
    const letters = l.replace(/[^A-Za-zÀ-ÿ]/g, '');
    return letters.length >= 4 && letters === letters.toUpperCase();
  }

  // pages: array of {n, lines:[...]} -> passages
  function buildPassages(pages) {
    const out = []; let cur = '';
    const isHead = l => isCaps(l) && l.length >= 8 && l.length < 90 && !/^\d/.test(l);
    for (const p of pages) {
      const lines = p.lines.map(l => l.replace(/\s+/g, ' ').trim()).filter(l => l && !/^(\S ){3,}\S?( |$)/.test(l));
      let buf = [], len = 0, label = cur;
      const flush = () => { if (buf.length) out.push({ p: p.n, t: label || 'Page ' + p.n, x: buf.join('\n') }); };
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (isHead(l)) {
          // join a heading that runs over two lines
          if (i > 0 && isHead(lines[i - 1]) && buf.length) cur = (cur + ' ' + l).slice(0, 120); else cur = l;
          if (buf.length <= 2 || (i > 0 && isHead(lines[i - 1]) && buf.length <= 3)) label = cur;
        }
        buf.push(l); len += l.length;
        if (len > 520) { flush(); buf = buf.slice(-2); len = buf.join('').length; label = cur; if (i === lines.length - 1) buf = []; }
      }
      if (buf.length && (out.length === 0 || out[out.length - 1].p !== p.n || len > 60)) flush();
    }
    return out;
  }

  function buildIndex(passages) {
    const df = new Map(); let total = 0;
    const docs = passages.map(ps => {
      const tf = new Map(); const tt = new Set(tokens(ps.t));
      const tk = tokens(ps.x); total += tk.length;
      for (const w of tk) tf.set(w, (tf.get(w) || 0) + 1);
      for (const w of new Set([...tf.keys(), ...tt])) df.set(w, (df.get(w) || 0) + 1);
      return { tf, tt, len: tk.length, seq: tk };
    });
    const vocab = [...df.keys()].sort();
    return { passages, docs, df, vocab, avg: total / Math.max(1, docs.length), N: docs.length };
  }

  function expand(idx, q) {
    // exact term plus vocabulary words starting with it (prefix match), lower weight
    const res = [{ w: q, wt: 1 }];
    if (q.length >= 4 && !/^\d+$/.test(q)) {
      let lo = 0, hi = idx.vocab.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (idx.vocab[m] < q) lo = m + 1; else hi = m; }
      for (let i = lo; i < idx.vocab.length && idx.vocab[i].startsWith(q) && res.length < 12; i++)
        if (idx.vocab[i] !== q) res.push({ w: idx.vocab[i], wt: 0.6 });
    }
    return res;
  }

  function search(idx, query, limit = 20) {
    const qt = [...new Set(tokens(query))];
    if (!qt.length) return { terms: [], hits: [] };
    const k1 = 1.2, b = 0.75, scores = new Map(), matched = new Map();
    const groups = qt.map(q => expand(idx, q));
    groups.forEach((g, gi) => {
      for (const { w, wt } of g) {
        const df = idx.df.get(w); if (!df) continue;
        const idf = Math.log(1 + (idx.N - df + 0.5) / (df + 0.5));
        idx.docs.forEach((d, i) => {
          const f = d.tf.get(w) || 0, inTitle = d.tt.has(w);
          if (!f && !inTitle) return;
          let s = f ? idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d.len / idx.avg)) : 0;
          if (inTitle) s += idf * 0.45;
          s *= wt;
          scores.set(i, (scores.get(i) || 0) + s);
          let m = matched.get(i); if (!m) matched.set(i, m = new Set()); m.add(gi);
        });
      }
    });
    const hits = [];
    for (const [i, s] of scores) {
      const cover = matched.get(i).size / qt.length;
      // reward passages that contain all the question words, and close together
      let prox = 0;
      if (qt.length > 1 && cover === 1) {
        const seq = idx.docs[i].seq, last = new Array(qt.length).fill(-99); let best = 1e9;
        seq.forEach((w, pos) => { groups.forEach((g, gi) => { if (g.some(x => x.w === w)) last[gi] = pos; }); const span = pos - Math.min(...last); if (Math.min(...last) >= 0) best = Math.min(best, span); });
        prox = best < 1e9 ? Math.max(0, 1 - best / 40) : 0;
      }
      hits.push({ i, s: s * (0.35 + 0.65 * cover * cover) * (1 + 0.5 * prox) });
    }
    hits.sort((a, b) => b.s - a.s);
    const words = new Set(); groups.flat().forEach(x => words.add(x.w));
    return { terms: [...words], hits: hits.slice(0, limit).map(h => ({ ...idx.passages[h.i], score: h.s })) };
  }

  // compact form to save in the browser
  function pack(passages) { return JSON.stringify(passages.map(p => [p.p, p.t, p.x])); }
  function unpack(s) { return JSON.parse(s).map(a => ({ p: a[0], t: a[1], x: a[2] })); }

  const api = { fold, tokens, stem, buildPassages, buildIndex, search, pack, unpack };
  if (typeof module !== 'undefined') module.exports = api; else root.Core = api;
})(this);
