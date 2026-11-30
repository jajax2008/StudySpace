/* StudySpace upgrade layer (loaded last).
     1. startup hand-off: the sticky note and Quick Add stay hidden until the
        launch screen has finished
     2. toast banner with a 10 second auto-dismiss
     3. Focus section redesign
     4. Savings goal board + animated jar + Home widget
     5. StudyBuddy chat history (rename, reopen, delete)
     6. Home tab guard: tapping Home while on Home never rebuilds the buddies

   Everything is additive and guarded. Motion is transform/opacity only. */
(function () {
  try {
    var $id = function (id) { return document.getElementById(id) };
    var REDUCE = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    var fmt = function (n) {
      return '\u20b1' + Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };
    var stub = function () { return '' };
    if (typeof window.render !== 'function') return;

    /* ================= 1. STARTUP ================= */
    var bootAt = Date.now();
    function bootOff() {
      var b = $id('ssBoot');
      if (!b || b.classList.contains('out')) return;
      b.classList.add('out');
      setTimeout(function () { if (b && b.parentNode) b.parentNode.removeChild(b) }, 430);
    }
    function appReady() {
      if (document.querySelector('.acc-shell')) return true;   /* the sign-in gate is up */
      if (!window.__booted) return false;
      var v = $id('view');
      if (!v) return false;
      return !/Starting up/i.test(v.textContent || '');
    }
    var bootPoll = setInterval(function () {
      if (appReady()) { clearInterval(bootPoll); setTimeout(bootOff, 240) }
      else if (Date.now() - bootAt > 5000) { clearInterval(bootPoll); bootOff() }
    }, 120);

    /* ================= 2. TOAST ================= */
    var TOAST_MS = 10000, toastT = 0;
    window.banner = banner = function (msg) {
      var b = $id('bn');
      if (!b) {
        b = document.createElement('div');
        b.id = 'bn';
        b.className = 'banner';
        b.setAttribute('role', 'alert');
        b.setAttribute('aria-live', 'polite');
        document.body.appendChild(b);
      }
      b.innerHTML = '<span class="tb-i" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 7.5v5.2M12 16.3h.01M12 3.6a8.4 8.4 0 1 0 0 16.8 8.4 8.4 0 0 0 0-16.8Z"/></svg></span>' +
        '<span class="tb-t"></span><button class="tb-x" type="button" aria-label="Dismiss">\u00d7</button>';
      b.querySelector('.tb-t').textContent = String(msg == null ? '' : msg);
      b.classList.remove('out', 'in');
      void b.offsetWidth;
      b.classList.add('in');
      clearTimeout(toastT);
      var hide = function () {
        clearTimeout(toastT);
        if (!b.parentNode || b.classList.contains('out')) return;
        b.classList.add('out');
        setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b) }, 250);
      };
      b.onclick = hide;
      b.querySelector('.tb-x').onclick = function (e) { e.stopPropagation(); hide() };
      toastT = setTimeout(hide, TOAST_MS);
    };
    window.addEventListener('pagehide', function () { clearTimeout(toastT) });

    /* ================= 3. FOCUS ================= */
    var baseFocus = typeof focus === 'function' ? focus : null;
    if (baseFocus) {
      focus = function () {
        var sess = S.sessions.filter(function (x) { return x.date === todayStr() });
        var mins = typeof focusToday === 'function' ? focusToday() : 0;
        var st = typeof streak === 'function' ? streak() : 0;
        var modes = [['p', 'Pomodoro', '25 / 5'], ['d', 'Deep work', '52 / 17'], ['c', 'Custom', 'Your own']];
        return '<h1>Focus Room</h1><p class="sub">One session at a time. Everything else can wait.</p>' +
          '<div class="fc-hero">' +
            '<div class="modes fc-modes">' + modes.map(function (m) {
              return '<button data-mode="' + m[0] + '" class="' + (T.mode === m[0] ? 'on' : '') + '">' + m[1] + '<br><small>' + m[2] + '</small></button>';
            }).join('') + '</div>' +
            ringHTML() +
            '<div class="ctrl fc-ctrl"><button id="tgo">' + (T.running ? 'Pause' : 'Start') + '</button>' +
            '<button class="ghost" id="treset">Reset</button><button class="ghost" id="tskip">Skip</button></div>' +
          '</div>' +
          (T.mode === 'c' ? '<div class="two fc-custom"><label>Focus minutes<input id="cf" type="number" inputmode="numeric" min="1" max="180" value="' + T.f + '"></label>' +
            '<label>Break minutes<input id="cb" type="number" inputmode="numeric" min="1" max="60" value="' + T.b + '"></label></div>' : '') +
          '<div class="fc-stats">' +
            '<div class="fc-stat"><small>Today</small><b>' + mins + ' min</b></div>' +
            '<div class="fc-stat"><small>Sessions</small><b>' + sess.length + '</b></div>' +
            '<div class="fc-stat"><small>Streak</small><b>' + st + ' d</b></div>' +
          '</div>' +
          '<label class="fc-lab">Studying<select id="tsubj"><option value="">No subject</option>' +
            S.subjects.map(function (s) {
              return '<option value="' + s.id + '"' + (T.subj === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>';
            }).join('') + '</select></label>' +
          sndSel() + weekBySubject();
      };
    }

    /* ================= 4. SAVINGS ================= */
    /* An ipon challenge chart: choose the bills you actually save with and get
       a neatly grouped board worth a little more than the goal. Nothing is
       shuffled, so the chart reads like a real challenge sheet. */
    var SV_ALL = [10, 20, 50, 100, 500, 1000];
    var SV_MAXTILES = 260;
    var SV_TINT = { 10: '#7fae8b', 20: '#c08a45', 50: '#5f93b5', 100: '#a86f8c', 500: '#8a77b5', 1000: '#b1854a' };
    var svSaveT = 0;
    var SVDEN = null;               /* pending bill selection while the form is open */
    var SVEDIT = false;             /* the setup form was opened for an existing board */

    function svFmt(n) { return '\u20b1' + Math.round(Number(n) || 0).toLocaleString('en-PH') }
    function svTint(d) { return SV_TINT[d] || 'var(--accent)' }

    /* stored inside S.wallet so it travels with the account like the rest of
       the money data */
    function SV() {
      if (!S.wallet || typeof S.wallet !== 'object') S.wallet = { tx: [], avail: 0, goals: [] };
      if (!S.wallet.jar || typeof S.wallet.jar !== 'object') S.wallet.jar = { goal: 0, dens: SV_ALL.slice(), tiles: [] };
      var j = S.wallet.jar;
      if (!Array.isArray(j.tiles)) j.tiles = [];
      if (!Array.isArray(j.dens) || !j.dens.length) {
        var seen = {};
        j.tiles.forEach(function (t) { if (t && SV_ALL.indexOf(Number(t.v)) >= 0) seen[t.v] = 1 });
        j.dens = SV_ALL.filter(function (d) { return seen[d] });
        if (!j.dens.length) j.dens = SV_ALL.slice();
      }
      j.dens = j.dens.map(Number).filter(function (d) { return SV_ALL.indexOf(d) >= 0 });
      if (!j.dens.length) j.dens = SV_ALL.slice();
      if (j.v !== 2) {
        /* older boards: keep them, but tidy the order and drop junk */
        j.tiles = j.tiles.filter(function (t) { return t && Number(t.v) > 0 });
        j.tiles.sort(function (a, b) { return (Number(a.v) || 0) - (Number(b.v) || 0) });
        j.tiles.forEach(function (t) { t.v = Number(t.v); t.on = !!t.on; if (!t.id) t.id = uid() });
        j.v = 2;
      }
      return j;
    }
    function svSaved(sv) {
      return (sv.tiles || []).reduce(function (a, t) { return a + (t && t.on ? Number(t.v) || 0 : 0) }, 0);
    }
    /* Taps come in bursts; write once the burst settles instead of blocking the
       tap with a synchronous localStorage write. Flushed on hide so nothing is
       ever lost if the app is swiped away. */
    function svSaveSoon() { clearTimeout(svSaveT); svSaveT = setTimeout(function () { svSaveT = 0; save() }, 320) }
    function svFlush() { if (svSaveT) { clearTimeout(svSaveT); svSaveT = 0; save() } }
    window.addEventListener('pagehide', svFlush);
    document.addEventListener('visibilitychange', function () { if (document.hidden) svFlush() });
    function svRound(n) { n = Math.round((Number(n) || 0) / 10) * 10; return Math.max(10, n) }

    /* Tiles grouped by bill, smallest first, keeping their index so a tap can
       shade exactly the tile it came from. */
    function svGroups(sv) {
      var map = {}, order = [];
      (sv.tiles || []).forEach(function (t, i) {
        var v = Number(t.v) || 0;
        if (!map[v]) { map[v] = []; order.push(v) }
        map[v].push({ t: t, i: i });
      });
      order.sort(function (a, b) { return a - b });
      return order.map(function (v) { return { d: v, items: map[v] } });
    }

    /* A generous, organised board. Smaller bills turn up far more often than
       big ones, and the total lands a little above the goal rather than on it,
       so there is always room to keep shading past the target. */
    function svBuild(goal, dens) {
      dens = (Array.isArray(dens) && dens.length ? dens : SV_ALL).map(Number)
        .filter(function (d) { return SV_ALL.indexOf(d) >= 0 });
      if (!dens.length) dens = SV_ALL.slice();
      dens = dens.slice().sort(function (a, b) { return a - b });
      var target = Math.max(goal * 1.3, goal + 200);
      var w = dens.map(function (d) { return 1 / Math.sqrt(d) });
      var k = 1, pass, total;
      for (pass = 0; pass < 40; pass++) {
        total = 0;
        dens.forEach(function (d, i) { total += Math.max(1, Math.round(k * w[i])) * d });
        if (!total) break;
        if (Math.abs(total - target) <= target * 0.02) break;
        k *= target / total;
      }
      var counts = dens.map(function (d, i) { return Math.max(1, Math.min(60, Math.round(k * w[i]))) });
      var tiles = counts.reduce(function (a, c) { return a + c }, 0);
      var sum = counts.reduce(function (a, c, i) { return a + c * dens[i] }, 0);
      var guard = 0;
      while (tiles > SV_MAXTILES && guard++ < 400) {
        var big = 0;
        counts.forEach(function (c, i) { if (c > counts[big]) big = i });
        if (counts[big] <= 1) break;
        counts[big]--; tiles--; sum -= dens[big];
      }
      guard = 0;
      while (sum < goal && guard++ < 4000) {
        counts[dens.length - 1]++; tiles++; sum += dens[dens.length - 1];
      }
      guard = 0;
      while (tiles < 6 && guard++ < 24) { counts[0]++; tiles++; sum += dens[0] }
      var out = [];
      dens.forEach(function (d, i) {
        for (var n = 0; n < counts[i]; n++) out.push({ id: uid(), v: d, on: false });
      });
      return out;
    }

    function jarHTML(pct, small) {
      /* A jar that shows nothing looks broken, so even 1% shows a first bill. */
      var f = (pct || 0) > 0 ? Math.max(0.1, Math.min(1, pct / 100)) : 0.03;
      return '<div class="jar' + (small ? ' sm' : '') + '" id="svJar" aria-hidden="true">' +
        '<div class="jar-lid"></div><div class="jar-body">' +
        '<i class="jar-fill" id="svJarFill" style="transform:scaleY(' + f.toFixed(3) + ')"></i>' +
        '<i class="jar-gloss"></i></div></div>';
    }

    function svSetupView() {
      var sv = SV(), pre = [1000, 5000, 10000, 30000];
      var sel = (SVDEN && SVDEN.length) ? SVDEN : sv.dens;
      return '<button class="ghost" data-t="life">\u2039 Money &amp; Life</button>' +
        '<h1 style="margin-top:14px">Savings</h1><p class="sub">Pick a goal and the bills you really save with. The chart is yours to shade as you go.</p>' +
        '<div class="card sv-setup">' +
          '<label>How much are you saving for?<input id="svGoal" type="number" inputmode="numeric" min="1" step="10" placeholder="e.g. 10000" value="' + (sv.goal || '') + '"></label>' +
          '<div class="sv-quick">' + pre.map(function (p) {
            return '<button type="button" data-svpre="' + p + '">' + svFmt(p) + '</button>';
          }).join('') + '</div>' +
          '<div class="sv-lab">Bills on your chart</div>' +
          '<div class="sv-dens" id="svDens">' + SV_ALL.map(function (d) {
            var on = sel.indexOf(d) >= 0;
            return '<button type="button" class="sv-den' + (on ? ' on' : '') + '" data-svden="' + d + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + svFmt(d) + '</button>';
          }).join('') + '</div>' +
          '<p class="sv-tip">Your chart adds a little extra on top of the goal, so you can stop as soon as your saved total reaches it.</p>' +
          '<button id="svGo" style="width:100%;margin-top:12px">Create my chart</button>' +
        '</div>' +
        (sv.goal && sv.tiles.length ? '<button class="ghost" data-svback="1" style="width:100%;margin-top:12px">Back to my chart</button>' : '') +
        '<p class="sub" style="margin-top:12px">Saved on this device, and with your account when you are signed in.</p>';
    }

    function svBill(t, i) {
      return '<button class="sv-bill' + (t.on ? ' on' : '') + '" data-svtap="' + i + '" data-den="' + t.v + '" aria-pressed="' + (t.on ? 'true' : 'false') + '">' +
        '<i class="sv-ink" aria-hidden="true"></i>' +
        '<span class="sv-amt">' + svFmt(t.v) + '</span>' +
        '<small>' + (t.on ? 'saved' : 'tap') + '</small>' +
        '<i class="sv-chk" aria-hidden="true">\u2713</i></button>';
    }

    function savingsView() {
      var sv = SV(), goal = sv.goal || 0;
      if (SVEDIT) return svSetupView();
      if (!goal || !sv.tiles.length) return svSetupView();
      var saved = svSaved(sv), pct = goal ? Math.round(saved / goal * 100) : 0;
      var done = saved >= goal;
      var groups = svGroups(sv);
      var rows = groups.map(function (g) {
        var n = 0;
        g.items.forEach(function (it) { if (sv.tiles[it.i] && sv.tiles[it.i].on) n++ });
        return '<tr id="svRow-' + g.d + '"><td><i class="sv-dot" style="background:' + svTint(g.d) + '"></i>' + svFmt(g.d) + '</td>' +
          '<td class="sv-c">' + n + '</td><td class="sv-s">' + svFmt(n * g.d) + '</td></tr>';
      }).join('');
      return '<button class="ghost" data-t="life">\u2039 Money &amp; Life</button>' +
        '<h1 style="margin-top:14px">Savings</h1><p class="sub">Tap the bills you have put away. Tap one again to take it back out.</p>' +
        '<div class="sv-head' + (done ? ' done' : '') + '">' +
          '<div><div class="sv-cap">Saved so far</div>' +
            '<div class="sv-num" id="svSaved">' + svFmt(saved) + '</div>' +
            '<div class="sv-of">of <b id="svGoalTxt">' + svFmt(goal) + '</b> \u00b7 <span id="svPct">' + pct + '%</span></div>' +
          '</div><div class="sv-jarwrap">' + jarHTML(pct) + '</div>' +
        '</div>' +
        '<div class="sv-badge" id="svBadge" role="status"' + (done ? '' : ' hidden') + '><span class="sv-badge-i" aria-hidden="true">\u2728</span>' +
          '<span><b>Goal reached!</b><small>Keep shading if you like. Every extra bill still counts.</small></span></div>' +
        '<div class="sv-prog"><i id="svBarFill" style="transform:scaleX(' + Math.min(1, pct / 100).toFixed(3) + ')"></i></div>' +
        '<p class="sv-hint" id="svHint">' + (done ? 'Past your goal. Beautiful work.' : (saved ? 'Keep going \u2014 ' + svFmt(goal - saved) + ' to go.' : 'Every bill here is one small choice. Start anywhere.')) + '</p>' +
        groups.map(function (g) {
          return '<section class="sv-group"><div class="sv-gh"><b>' + svFmt(g.d) + '</b><span>' + g.items.length + ' bills \u00b7 ' + svFmt(g.items.length * g.d) + '</span></div>' +
            '<div class="sv-grid">' + g.items.map(function (it) { return svBill(it.t, it.i) }).join('') + '</div></section>';
        }).join('') +
        '<div class="sv-tablewrap"><table class="sv-table"><thead><tr><th>Bill</th><th>Shaded</th><th>Subtotal</th></tr></thead><tbody>' + rows + '</tbody>' +
        '<tfoot><tr><td>Total saved</td><td class="sv-tc">' + (function () {
          var n = 0; groups.forEach(function (g) { g.items.forEach(function (it) { if (sv.tiles[it.i] && sv.tiles[it.i].on) n++ }) }); return n;
        })() + '</td><td class="sv-ts">' + svFmt(saved) + ' <small>/ ' + svFmt(goal) + '</small></td></tr></tfoot></table></div>' +
        '<div class="sv-foot"><button class="ghost" data-svedit="1">Edit bills</button><button class="ghost" data-svreset="1">Reset board</button><button class="ghost" data-svnew="1">New goal</button></div>';
    }

    function svPaint() {
      var sv = SV(), goal = sv.goal || 0, saved = svSaved(sv);
      var pct = goal ? Math.round(saved / goal * 100) : 0;
      var f = Math.max(saved > 0 ? 0.08 : 0.03, Math.min(1, pct / 100));
      var set = function (id, val) { var el = $id(id); if (el) el.textContent = val };
      set('svSaved', svFmt(saved));
      set('svGoalTxt', svFmt(goal));
      set('svPct', pct + '%');
      set('svHint', saved >= goal ? 'Past your goal. Beautiful work.' :
        (saved ? 'Keep going \u2014 ' + svFmt(goal - saved) + ' to go.' : 'Every bill here is one small choice. Start anywhere.'));
      var bar = $id('svBarFill'); if (bar) bar.style.transform = 'scaleX(' + Math.min(1, pct / 100).toFixed(3) + ')';
      var fill = $id('svJarFill'); if (fill) fill.style.transform = 'scaleY(' + f.toFixed(3) + ')';
      var count = 0;
      svGroups(sv).forEach(function (g) {
        var row = $id('svRow-' + g.d); if (!row) return;
        var n = 0;
        g.items.forEach(function (it) { if (sv.tiles[it.i] && sv.tiles[it.i].on) { n++; count++ } });
        var c = row.querySelector('.sv-c'), sub = row.querySelector('.sv-s');
        if (c) c.textContent = n;
        if (sub) sub.textContent = svFmt(n * g.d);
      });
      var tc = document.querySelector('.sv-table .sv-tc');
      if (tc) tc.textContent = count;
      var ts = document.querySelector('.sv-table .sv-ts');
      if (ts) ts.innerHTML = svFmt(saved) + ' <small>/ ' + svFmt(goal) + '</small>';
      var done = goal > 0 && saved >= goal;
      var head = document.querySelector('.sv-head');
      if (head) head.classList.toggle('done', done);
      var badge = $id('svBadge');
      if (badge) {
        if (done) {
          if (badge.hidden) {
            badge.hidden = false;
            badge.classList.remove('pop'); void badge.offsetWidth; badge.classList.add('pop');
            svCelebrate();
          }
        } else badge.hidden = true;
      }
    }

    function svCelebrate() {
      if (REDUCE) return;
      var head = document.querySelector('.sv-head'); if (!head) return;
      for (var i = 0; i < 9; i++) {
        (function (i) {
          var s = document.createElement('i');
          s.className = 'sv-conf';
          s.style.left = (8 + Math.random() * 84).toFixed(1) + '%';
          s.style.animationDelay = (i * 45) + 'ms';
          s.style.setProperty('--cr', (Math.random() * 220 - 110).toFixed(0) + 'deg');
          s.style.setProperty('--cy', (-16 - Math.random() * 46).toFixed(0) + 'px');
          s.addEventListener('animationend', function () { if (s.parentNode) s.parentNode.removeChild(s) });
          head.appendChild(s);
        })(i);
      }
    }

    function svBumpJar() {
      var jar = $id('svJar'); if (!jar || REDUCE) return;
      jar.classList.remove('bump');
      void jar.offsetWidth;
      jar.classList.add('bump');
      setTimeout(function () { jar.classList.remove('bump') }, 520);
    }

    /* A bill leaves the tile and drops into the jar: one compositor-only
       animation, then the node is removed so the DOM never grows. */
    function svDrop(tileEl, val) {
      if (REDUCE || !tileEl || !tileEl.animate) return;
      var jar = $id('svJar'); if (!jar) return;
      var a = tileEl.getBoundingClientRect(), b = jar.getBoundingClientRect();
      if (!a.width || !b.width) return;
      var fly = document.createElement('div');
      fly.className = 'sv-fly';
      fly.textContent = svFmt(val);
      var w = Math.min(84, Math.max(44, a.width)), h = Math.min(34, a.height);
      fly.style.cssText = 'left:' + (a.left + a.width / 2 - w / 2) + 'px;top:' + (a.top + a.height / 2 - h / 2) +
        'px;width:' + w + 'px;height:' + h + 'px';
      document.body.appendChild(fly);
      var dx = (b.left + b.width / 2) - (a.left + a.width / 2);
      var dy = (b.top + b.height * 0.42) - (a.top + a.height / 2);
      var anim = fly.animate([
        { transform: 'translate3d(0,0,0) scale(1) rotate(0deg)', opacity: 1 },
        { transform: 'translate3d(' + (dx * 0.45) + 'px,' + (dy * 0.3 - 46) + 'px,0) scale(.92) rotate(-9deg)', opacity: 1, offset: 0.5 },
        { transform: 'translate3d(' + dx + 'px,' + dy + 'px,0) scale(.52) rotate(14deg)', opacity: 0 }
      ], { duration: 620, easing: 'cubic-bezier(.32,.72,.3,1)' });
      /* remove the flying bill the moment its transition ends, not on a timer */
      anim.onfinish = function () {
        if (fly.parentNode) fly.parentNode.removeChild(fly);
        svBumpJar();
      };
    }

    function svPop(el, on) {
      if (REDUCE || !el) return;
      el.classList.remove('pop', 'unpop');
      void el.offsetWidth;
      el.classList.add(on ? 'pop' : 'unpop');
      setTimeout(function () { el.classList.remove('pop', 'unpop') }, 470);
    }

    function svSpark(el) {
      if (REDUCE || !el) return;
      for (var i = 0; i < 4; i++) {
        (function (i) {
          var s = document.createElement('i');
          s.className = 'sv-spk';
          var a = (i / 4) * Math.PI * 2 + Math.random();
          s.style.setProperty('--sx', (Math.cos(a) * (14 + Math.random() * 12)).toFixed(1) + 'px');
          s.style.setProperty('--sy', (Math.sin(a) * (12 + Math.random() * 10) - 6).toFixed(1) + 'px');
          s.addEventListener('animationend', function () { if (s.parentNode) s.parentNode.removeChild(s) });
          el.appendChild(s);
        })(i);
      }
    }

    function svTap(idx, el) {
      var sv = SV(), t = sv.tiles[idx];
      if (!t) return;
      t.on = !t.on;
      if (el) {
        el.classList.toggle('on', t.on);
        el.setAttribute('aria-pressed', t.on ? 'true' : 'false');
        var sub = el.querySelector('small');
        if (sub) sub.textContent = t.on ? 'saved' : 'tap';
        svPop(el, t.on);
      }
      if (t.on) { svDrop(el, t.v); svSpark(el) }
      svPaint();
      svSaveSoon();
    }

    function svCreate(goal, dens) {
      goal = svRound(goal);
      var sv = SV();
      sv.goal = goal;
      sv.dens = (Array.isArray(dens) && dens.length ? dens : SV_ALL).map(Number)
        .filter(function (d) { return SV_ALL.indexOf(d) >= 0 }).sort(function (a, b) { return a - b });
      if (!sv.dens.length) sv.dens = SV_ALL.slice();
      sv.tiles = svBuild(goal, sv.dens);
      sv.v = 2;
      sv.created = Date.now();
      SVDEN = null;
      SVEDIT = false;
      save();
      render();
      var v = $id('view'); if (v) v.scrollTop = 0;
      var total = sv.tiles.reduce(function (a, t) { return a + t.v }, 0);
      banner('Chart ready: ' + sv.tiles.length + ' bills worth ' + svFmt(total) + ' for a ' + svFmt(goal) + ' goal.');
    }

    function svWidgetHTML() {
      var sv = SV(), goal = sv.goal || 0;
      if (!goal || !sv.tiles.length) {
        return '<button class="sv-w" data-svopen="1"><span class="sv-jarwrap">' + jarHTML(0, true) + '</span>' +
          '<span class="sv-wt"><b>Savings jar</b><small>Set a goal and start filling it</small></span>' +
          '<span aria-hidden="true" style="color:var(--muted)">\u203a</span></button>';
      }
      var saved = svSaved(sv), pct = Math.min(100, Math.round(saved / goal * 100));
      return '<button class="sv-w" data-svopen="1"><span class="sv-jarwrap">' + jarHTML(pct, true) + '</span>' +
        '<span class="sv-wt"><b>Savings \u00b7 ' + svFmt(saved) + ' / ' + svFmt(goal) + '</b>' +
        '<small>' + (saved >= goal ? 'Goal reached' : pct === 0 ? 'Not started yet' : pct + '% of the way there') + '</small>' +
        '<span class="sv-wp"><i style="transform:scaleX(' + (Math.min(100, pct) / 100).toFixed(3) + ')"></i></span></span>' +
        '<span aria-hidden="true" style="color:var(--muted)">\u203a</span></button>';
    }
    window.svWidgetHTML = svWidgetHTML;

    function svTile() {
      var sv = SV(), goal = sv.goal || 0, saved = svSaved(sv);
      var sub = goal ? svFmt(saved) + ' of ' + svFmt(goal) : 'Set a goal';
      return '<button class="tile" data-svopen="1" style="--tc:#3d7a5a"><span class="ti" style="--tc:#3d7a5a">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9h12l-1.2 11H7.2zM9 9V6.5a3 3 0 0 1 6 0V9M12 12.5v4M10 14.5h4"/></svg></span>' +
        '<b>Savings</b><small>' + esc(sub) + '</small></button>';
    }

    var baseLife = typeof life === 'function' ? life : null;
    if (baseLife) {
      life = function () {
        if (hv === 'savings') return savingsView();
        var h = baseLife.apply(this, arguments);
        if (hv) return h;
        var anchor = tileAnchor(h);
        return anchor < 0 ? h : h.slice(0, anchor) + svTile() + h.slice(anchor);
      };
    }
    function tileAnchor(h) {
      var a = h.indexOf('data-mod="lifebuddy"');
      if (a < 0) return -1;
      var b = h.lastIndexOf('<button', a);
      return b < 0 ? -1 : b;
    }

    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-svopen],[data-svtap],[data-svpre],[data-svreset],[data-svnew],[data-svden],[data-svedit],[data-svback]');
      if (!b) return;
      var d = b.dataset;
      if (d.svopen) {
        e.preventDefault(); e.stopPropagation();
        SVDEN = null; SVEDIT = false;
        tab = 'life'; hv = 'savings'; L = null; render();
        var v = $id('view'); if (v) v.scrollTop = 0;
        return;
      }
      if (d.svtap !== undefined) {
        e.preventDefault(); e.stopPropagation();
        svTap(+d.svtap, b);
        return;
      }
      if (d.svden !== undefined) {
        e.preventDefault(); e.stopPropagation();
        var on = !b.classList.contains('on');
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        var picked = [];
        var box = $id('svDens');
        if (box) box.querySelectorAll('.sv-den.on').forEach(function (x) { picked.push(+x.dataset.svden) });
        SVDEN = picked;
        return;
      }
      if (d.svpre !== undefined) {
        e.preventDefault(); e.stopPropagation();
        var inp = $id('svGoal');
        if (inp) { inp.value = d.svpre; inp.focus(); }
        return;
      }
      if (d.svedit) {
        e.preventDefault(); e.stopPropagation();
        var sv = SV();
        SVDEN = (sv.dens || SV_ALL).slice();
        SVEDIT = true;
        render();
        var v2 = $id('view'); if (v2) v2.scrollTop = 0;
        return;
      }
      if (d.svback) {
        e.preventDefault(); e.stopPropagation();
        SVDEN = null; SVEDIT = false; render();
        var v3 = $id('view'); if (v3) v3.scrollTop = 0;
        return;
      }
      if (d.svreset) {
        e.preventDefault(); e.stopPropagation();
        if (sure(b, 'Tap again to reset')) {
          var s1 = SV();
          s1.tiles.forEach(function (t) { t.on = false });
          save(); render();
        }
        return;
      }
      if (d.svnew) {
        e.preventDefault(); e.stopPropagation();
        if (sure(b, 'Tap again for a new goal')) {
          var s2 = SV();
          s2.goal = 0; s2.tiles = []; s2.dens = SV_ALL.slice();
          SVDEN = null; SVEDIT = false;
          save(); render();
        }
        return;
      }
    }, true);

    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('#svGo');
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      var inp = $id('svGoal'), goal = inp ? +inp.value : 0;
      if (!(goal > 0)) { if (inp) inp.focus(); banner('Enter how much you want to save first.'); return }
      if (goal > 100000000) { banner('That goal is too large. Try a smaller amount.'); return }
      var picked = [];
      var box = $id('svDens');
      if (box) box.querySelectorAll('.sv-den.on').forEach(function (x) { picked.push(+x.dataset.svden) });
      if (!picked.length) { banner('Pick at least one bill for your chart.'); return }
      svCreate(goal, picked);
    }, true);

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      var el = e.target;
      if (el && el.id === 'svGoal') { e.preventDefault(); var b = $id('svGo'); if (b) b.click() }
    });

    /* ================= 5. STUDYBUDDY CHAT HISTORY ================= */
    var BUDDY_KEY = 'studyspace-buddy-chats';
    var BH = { sessions: [], active: '', open: false };
    try {
      var rawBH = JSON.parse(localStorage.getItem(BUDDY_KEY) || '[]');
      if (Array.isArray(rawBH)) {
        BH.sessions = rawBH.filter(function (s) {
          return s && typeof s.id === 'string' && Array.isArray(s.msgs);
        }).slice(0, 40);
      }
    } catch (e) { }

    function bhSave() {
      try { localStorage.setItem(BUDDY_KEY, JSON.stringify(BH.sessions.slice(0, 40))) } catch (e) { }
    }
    function bhId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }
    function bhFind(id) {
      for (var i = 0; i < BH.sessions.length; i++) if (BH.sessions[i].id === id) return BH.sessions[i];
      return null;
    }
    function bhTitle(msgs) {
      for (var i = 0; i < msgs.length; i++) {
        if (msgs[i].role === 'u') {
          var t = (typeof ssClean === 'function' ? ssClean(msgs[i].text) : msgs[i].text) || '';
          t = t.replace(/\s+/g, ' ').trim();
          if (t) return t.slice(0, 46);
        }
      }
      return 'New chat';
    }
    function bhSync() {
      try {
        if (typeof B === 'undefined' || !B || !Array.isArray(B.chat) || !B.chat.length) return;
        var s = bhFind(BH.active);
        if (!s) { s = { id: bhId(), title: '', at: Date.now(), msgs: [] }; BH.sessions.unshift(s); BH.active = s.id }
        s.msgs = B.chat.slice(-60);
        s.at = Date.now();
        if (!s.title || s.title === 'New chat') s.title = bhTitle(s.msgs);
        BH.sessions = BH.sessions.filter(function (x) { return x !== s });
        BH.sessions.unshift(s);
        bhSave();
      } catch (e) { }
    }
    function bhWhen(at) {
      try {
        var d = new Date(at), today = new Date();
        if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
        return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' \u00b7 ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
      } catch (e) { return '' }
    }
    function bhPanel() {
      var list = BH.sessions;
      return '<div class="bh-panel"><div class="bh-h"><b>Chat history</b><small>' + list.length + ' saved</small></div>' +
        '<div class="bh-list">' + (list.length ? list.map(function (s) {
          return '<div class="bh-row' + (s.id === BH.active ? ' on' : '') + '">' +
            '<div class="bh-main"><input class="bh-ren" data-bhren="' + s.id + '" value="' + esc(s.title || 'New chat') + '" maxlength="46" aria-label="Chat name">' +
            '<small>' + esc(bhWhen(s.at)) + ' \u00b7 ' + s.msgs.length + ' messages</small></div>' +
            '<button class="bh-go" data-bhopen="' + s.id + '">Open</button>' +
            '<button class="bh-x" data-bhdel="' + s.id + '" aria-label="Delete chat">\u00d7</button></div>';
        }).join('') : '<div class="empty" style="margin:4px 0">No saved chats yet. Your conversation is saved automatically.</div>') +
        '</div></div>';
    }

    var baseBuddy = typeof buddyView === 'function' ? buddyView : null;
    if (baseBuddy) {
      buddyView = function () {
        var h = baseBuddy.apply(this, arguments);
        try {
          if (B.mode === 'quiz') return h;
          bhSync();
          var tag = 'StudyBuddy AI</h1>';
          var at = h.indexOf(tag);
          if (at < 0) return h;
          var bar = '<div class="bh-bar"><button class="ghost" id="bhToggle">' +
            (BH.open ? 'Close history' : 'History' + (BH.sessions.length ? ' (' + BH.sessions.length + ')' : '')) +
            '</button><button class="ghost" id="bhNew">New chat</button></div>';
          h = h.slice(0, at + tag.length) + bar + (BH.open ? bhPanel() : '') + h.slice(at + tag.length);
        } catch (e) { }
        return h;
      };
    }

    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('#bhToggle,#bhNew,[data-bhopen],[data-bhdel]');
      if (!b) return;
      var d = b.dataset || {};
      if (b.id === 'bhToggle') { BH.open = !BH.open; render(); return }
      if (b.id === 'bhNew') { bhSync(); BH.active = ''; B.chat = []; BH.open = false; render(); return }
      if (d.bhopen) {
        var s = bhFind(d.bhopen);
        if (!s) return;
        bhSync();
        BH.active = s.id;
        B.chat = (s.msgs || []).slice();
        B.mode = '';
        BH.open = false;
        render();
        var cb = $id('chatbox'); if (cb) cb.scrollTop = cb.scrollHeight;
        return;
      }
      if (d.bhdel) {
        if (!sure(b, 'Delete?')) return;
        BH.sessions = BH.sessions.filter(function (x) { return x.id !== d.bhdel });
        if (BH.active === d.bhdel) { BH.active = ''; B.chat = [] }
        bhSave(); render();
        return;
      }
    });

    document.addEventListener('change', function (e) {
      var el = e.target;
      if (!el || !el.dataset || !el.dataset.bhren) return;
      var s = bhFind(el.dataset.bhren);
      if (!s) return;
      var t = (el.value || '').trim().slice(0, 46);
      s.title = t || 'New chat';
      bhSave();
    });

    var baseRender = render;
    render = function () {
      var out = baseRender.apply(this, arguments);
      try {
        if (tab === 'acad' && hv === 'buddy' && B.mode !== 'quiz') bhSync();
      } catch (e) { }
      return out;
    };

    /* ================= 6. HOME TAB GUARD ================= */
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('nav button[data-t]');
      if (!b) return;
      var t = b.dataset.t;
      if (t !== tab) return;
      if (t === 'home' && !hv && !curSub && !L) {
        /* already home: scroll up instead of rebuilding the buddies */
        e.preventDefault(); e.stopPropagation();
        var v = $id('view');
        if (v) {
          if (v.scrollTo) v.scrollTo({ top: 0, behavior: REDUCE ? 'auto' : 'smooth' });
          else v.scrollTop = 0;
        }
      }
    }, true);

  } catch (err) {
    try { console.error('upgrade layer failed', err) } catch (e) { }
    try {
      var b = document.getElementById('ssBoot');
      if (b) b.classList.add('out');
    } catch (e) { }
  }
})();
