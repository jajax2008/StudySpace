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
    /* A shelf of saving jars. Each jar shows one button per bill: a tap shades
       the bill, drops a note in and bumps the x1/x2 counter, while an action log
       keeps the last deposits so Undo can take one back. A jar either chases a
       target or has no limit at all. Only transform and opacity animate. */
    var SV_DENS = [10, 20, 50, 100, 500, 1000];
    var SV_TINT = { 10: '#7fae8b', 20: '#c08a45', 50: '#5f93b5', 100: '#a86f8c', 500: '#8a77b5', 1000: '#b1854a' };
    var SV_LOGMAX = 80, SV_HIST = 40, SV_JARSMAX = 20;
    var svSaveT = 0, svSwipeAt = 0, svSwitchAt = 0, svMode = 'goal', svTweenT = 0, svTouch = null;

    function svFmt(n) { return '\u20b1' + Math.round(Number(n) || 0).toLocaleString('en-PH') }
    function svTint(d) { return SV_TINT[d] || 'var(--accent)' }
    function svClampGoal(n) { n = Math.round(Number(n) || 0); return n > 0 ? Math.min(n, 100000000) : 0 }

    function svJar(name, goal, counts, at) {
      var c = {};
      SV_DENS.forEach(function (d) { var n = Math.round(Number((counts || {})[d]) || 0); c[d] = n > 0 ? n : 0 });
      return { id: uid(), name: String(name || 'My savings').slice(0, 28), goal: svClampGoal(goal), counts: c, log: [], at: at || Date.now() };
    }

    /* stored inside S.wallet so it travels with the account like the rest of
       the money data. The old tiled chart folds into the first jar. */
    function svStore() {
      if (!S.wallet || typeof S.wallet !== 'object') S.wallet = { tx: [], avail: 0, goals: [] };
      var w = S.wallet, st = w.savings;
      if (!st || typeof st !== 'object' || !Array.isArray(st.jars)) {
        var jars = [], old = w.jar && typeof w.jar === 'object' ? w.jar : null;
        if (old && Array.isArray(old.tiles) && old.tiles.length) {
          var counts = {};
          old.tiles.forEach(function (t) {
            if (!t || !t.on) return;
            var v = Number(t.v) || 0;
            if (SV_DENS.indexOf(v) < 0) return;
            counts[v] = (counts[v] || 0) + 1;
          });
          jars.push(svJar('My savings', Number(old.goal) || 0, counts, old.created));
        }
        st = w.savings = { v: 3, jars: jars, cur: jars.length ? jars[0].id : '', pin: '' };
        try { delete w.jar } catch (e) { }
      }
      if (!Array.isArray(st.jars)) st.jars = [];
      st.jars = st.jars.filter(function (j) { return j && typeof j === 'object' && j.id });
      st.jars.forEach(function (j) {
        if (typeof j.name !== 'string' || !j.name.trim()) j.name = 'My savings';
        j.name = j.name.trim().slice(0, 28);
        j.goal = svClampGoal(j.goal);
        if (!j.counts || typeof j.counts !== 'object') j.counts = {};
        Object.keys(j.counts).forEach(function (k) { if (SV_DENS.indexOf(+k) < 0) delete j.counts[k] });
        SV_DENS.forEach(function (d) { var n = Math.round(Number(j.counts[d]) || 0); j.counts[d] = n > 0 ? n : 0 });
        if (!Array.isArray(j.log)) j.log = [];
        j.log = j.log.filter(function (e) { return e && SV_DENS.indexOf(Number(e.d)) >= 0 }).slice(-SV_LOGMAX);
        if (j.at == null) j.at = Date.now();
      });
      if (!st.jars.some(function (j) { return j.id === st.cur })) st.cur = st.jars.length ? st.jars[0].id : '';
      if (st.pin && !st.jars.some(function (j) { return j.id === st.pin })) st.pin = '';
      return st;
    }
    function svCur(st) {
      st = st || svStore();
      return st.jars.filter(function (j) { return j.id === st.cur })[0] || null;
    }
    function svPinned(st) {
      st = st || svStore();
      if (!st.jars.length) return null;
      if (st.pin) {
        var hit = st.jars.filter(function (j) { return j.id === st.pin })[0];
        if (hit) return hit;
      }
      return svCur(st) || st.jars[st.jars.length - 1];
    }
    function svIndex(st, id) {
      for (var i = 0; i < st.jars.length; i++) if (st.jars[i].id === id) return i;
      return -1;
    }
    function svTotal(j) {
      var t = 0;
      SV_DENS.forEach(function (d) { t += (j.counts[d] || 0) * d });
      return t;
    }
    /* A goal jar fills in proportion. An open jar never caps: its fill creeps
       towards the brim, so saving more always shows more. */
    function svFill(total, goal) {
      if (goal > 0) return total > 0 ? Math.max(0.1, Math.min(1, total / goal)) : 0.04;
      if (!total) return 0.04;
      return Math.min(0.96, 0.1 + 0.86 * (1 - Math.exp(-total / 5000)));
    }
    function svHint(total, goal) {
      if (goal > 0) return total >= goal
        ? 'Goal reached. Every extra peso still counts.'
        : (total ? svFmt(goal - total) + ' to go. Keep going.' : 'Tap a bill below to make the first deposit.');
      return total ? 'No limit here. Save as much as you like.' : 'An open jar. Tap any bill to start.';
    }
    function svSaveSoon() { clearTimeout(svSaveT); svSaveT = setTimeout(function () { svSaveT = 0; save() }, 320) }
    function svFlush() { if (svSaveT) { clearTimeout(svSaveT); svSaveT = 0; save() } }
    window.addEventListener('pagehide', svFlush);
    document.addEventListener('visibilitychange', function () { if (document.hidden) svFlush() });

    function svWhen(at) {
      var ms = Date.now() - (Number(at) || 0);
      if (ms < 60000) return 'just now';
      if (ms < 3600000) return Math.floor(ms / 60000) + 'm ago';
      try {
        var d = new Date(at), now = new Date();
        if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
        return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' \u00b7 ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
      } catch (e) { return '' }
    }

    function jarHTML(frac, small) {
      var f = Math.max(0.03, Math.min(1, Number(frac) || 0));
      return '<div class="jar' + (small ? ' sm' : '') + '" id="svJar" aria-hidden="true">' +
        '<div class="jar-lid"></div><div class="jar-body">' +
        '<i class="jar-fill" id="svJarFill" style="transform:scaleY(' + f.toFixed(3) + ')"></i>' +
        '<i class="jar-gloss"></i></div></div>';
    }

    /* ---------- shelf: pills, dots, buttery switching ---------- */
    function svShelf(st) {
      var many = st.jars.length > 1;
      return '<div class="sv-shelf">' +
        '<div class="sv-pills" id="svPills">' +
          st.jars.map(function (j) {
            return '<button class="sv-pill' + (j.id === st.cur ? ' on' : '') + '" data-svjar="' + j.id + '"' +
              (j.id === st.cur ? ' aria-current="true"' : '') + '>' + esc(j.name) + '</button>';
          }).join('') +
          '<button class="sv-pill sv-pilladd" data-svnewsheet="1"><b aria-hidden="true">\uff0b</b>New saving</button>' +
        '</div>' +
        (many ? '<div class="sv-dots" id="svDots" aria-hidden="true">' + st.jars.map(function (j) {
          return '<i' + (j.id === st.cur ? ' class="on"' : '') + '></i>';
        }).join('') + '</div>' : '') +
      '</div>';
    }

    function svHistRow(e, fresh) {
      return '<div class="sv-hrow' + (fresh ? ' new' : '') + '">' +
        '<i class="sv-hdot" style="background:' + svTint(e.d) + '"></i>' +
        '<span class="sv-hamt"><b aria-hidden="true">+</b> Put ' + svFmt(e.d) + '</span>' +
        '<small class="sv-htime">' + esc(svWhen(e.at)) + '</small></div>';
    }
    function svHistRows(j) {
      var list = j.log.slice(-SV_HIST).reverse();
      if (!list.length) return '<div class="sv-hempty" id="svHEmpty">No deposits yet. Tap a bill above to start.</div>';
      return list.map(function (e) { return svHistRow(e, false) }).join('');
    }

    function svPane(j, st) {
      var goal = j.goal, total = svTotal(j), done = goal > 0 && total >= goal;
      var pct = goal ? Math.round(total / goal * 100) : 0;
      var pinned = st.pin ? st.pin === j.id : false;
      var goalDone = done ? '' : ' hidden';
      return '<div class="sv-pane" id="svPane">' +
        '<div class="sv-jhead">' +
          '<div class="sv-jt"><b>' + esc(j.name) + '</b><small>' + (goal ? 'Goal \u00b7 ' + svFmt(goal) : 'No goal \u00b7 no limit') + '</small></div>' +
          '<button class="sv-del" data-svdel="' + j.id + '" aria-label="Delete ' + esc(j.name) + '" title="Delete this jar">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5.4h4V7M6.6 7l.9 12.1h9l.9-12.1M10.4 10.6v5.4M13.6 10.6v5.4"/></svg></button>' +
          '<button class="sv-pin' + (pinned ? ' on' : '') + '" data-svpin="' + j.id + '" aria-pressed="' + (pinned ? 'true' : 'false') + '" title="Show this jar on Home">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.4 4h5.2l-.5 5.7 2.8 3.1H7.1l2.8-3.1zM12 12.8V20"/></svg>' +
            '<span>' + (pinned ? 'On Home' : 'Show on Home') + '</span></button>' +
        '</div>' +
        '<div class="sv-hero' + (done ? ' done' : '') + '" id="svHero">' +
          '<div class="sv-hero-t">' +
            '<span class="sv-cap">' + (goal ? 'Saved so far' : 'Total saved') + '</span>' +
            '<div class="sv-num" id="svSaved">' + svFmt(total) + '</div>' +
            '<div class="sv-of" id="svOf">' + (goal
              ? 'of <b>' + svFmt(goal) + '</b> \u00b7 <span id="svPct">' + pct + '%</span>'
              : '<span id="svPct">' + (total ? 'Growing nicely' : 'Every peso counts') + '</span>') + '</div>' +
          '</div>' +
          '<div class="sv-jarwrap">' + jarHTML(svFill(total, goal)) + '</div>' +
        '</div>' +
        (goal ? '<div class="sv-prog"><i id="svBarFill" style="transform:scaleX(' + Math.min(1, total / goal).toFixed(3) + ')"></i></div>' : '') +
        '<p class="sv-hint" id="svHint">' + esc(svHint(total, goal)) + '</p>' +
        '<div class="sv-badge" id="svDone" role="status"' + goalDone + '><span aria-hidden="true">\u2728</span>' +
          '<span><b>Goal reached!</b><small>Keep going if you like \u2014 every extra peso still counts.</small></span></div>' +
        '<div class="sv-dens" id="svDens">' + SV_DENS.map(function (d) {
          var n = j.counts[d] || 0;
          return '<button class="sv-den-btn' + (n ? ' on' : '') + '" data-svtap="' + d + '" data-den="' + d + '" aria-pressed="' + (n ? 'true' : 'false') + '" aria-label="Put ' + svFmt(d) + ' in ' + esc(j.name) + '">' +
            '<i class="sv-ink" aria-hidden="true"></i>' +
            '<span class="sv-damt">' + svFmt(d) + '</span>' +
            '<small>tap to put</small>' +
            '<span class="sv-count' + (n ? ' on' : '') + '" id="svBadge-' + d + '">x' + n + '</span>' +
          '</button>';
        }).join('') + '</div>' +
        '<div class="sv-histwrap">' +
          '<div class="sv-histh"><b>Recent activity</b><small id="svHcount">' + j.log.length + (j.log.length === 1 ? ' action' : ' actions') + '</small></div>' +
          '<div class="sv-hist" id="svHist">' + svHistRows(j) + '</div>' +
        '</div>' +
      '</div>';
    }

    function svEmptyView() {
      return '<button class="ghost" data-t="life">\u2039 Money &amp; Life</button>' +
        '<div class="sv-empty">' +
          '<div class="sv-empty-jar">' + jarHTML(0.05) + '</div>' +
          '<h1>Savings</h1>' +
          '<p class="sub">One jar for everything you are putting away. Name it, pick a target or leave it open, then tap a bill to start.</p>' +
          '<button class="sv-create" data-svnewsheet="1">New saving</button>' +
          '<p class="sv-quicktip">Saved on this device, and with your account when you are signed in.</p>' +
        '</div>';
    }

    function savingsView() {
      var st = svStore();
      if (!st.jars.length) return svEmptyView();
      var j = svCur(st);
      if (!j) { st.cur = st.jars[0].id; j = st.jars[0] }
      return '<div class="sv-top">' +
          '<button class="ghost" data-t="life">\u2039 Money &amp; Life</button>' +
          '<button class="sv-undo" id="svUndo" data-svundo="1"' + (j.log.length ? '' : ' disabled') + '>' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 8H5V4M5.6 8.4A7.5 7.5 0 1 1 5 14.4"/></svg>Undo</button>' +
        '</div>' +
        '<h1 style="margin-top:14px">Savings</h1>' +
        '<p class="sub">Tap a bill to put it in the jar. Swipe the card to move between jars.</p>' +
        svShelf(st) +
        '<div class="sv-stage" id="svStage">' + svPane(j, st) + '</div>';
    }

    /* ---------- painting ---------- */
    function svTween(el, from, to) {
      if (!el) return;
      cancelAnimationFrame(svTweenT);
      if (REDUCE) { el.textContent = svFmt(to); return }
      var t0 = performance.now(), dur = 220;
      var step = function (now) {
        var k = Math.min(1, (now - t0) / dur);
        var e = 1 - Math.pow(1 - k, 3);
        el.textContent = svFmt(from + (to - from) * e);
        if (k < 1) svTweenT = requestAnimationFrame(step);
      };
      svTweenT = requestAnimationFrame(step);
    }

    function svPaint(j, animate) {
      if (!j) return;
      var goal = j.goal, total = svTotal(j), done = goal > 0 && total >= goal;
      var savedEl = $id('svSaved');
      if (savedEl) {
        if (animate) {
          var from = Number(String(savedEl.textContent).replace(/[^\d]/g, '')) || 0;
          svTween(savedEl, from, total);
        } else savedEl.textContent = svFmt(total);
      }
      var of = $id('svOf');
      if (of) {
        if (goal) of.innerHTML = 'of <b>' + svFmt(goal) + '</b> \u00b7 <span id="svPct">' + Math.round(total / goal * 100) + '%</span>';
        else of.innerHTML = '<span id="svPct">' + (total ? 'Growing nicely' : 'Every peso counts') + '</span>';
      }
      var fill = $id('svJarFill');
      if (fill) fill.style.transform = 'scaleY(' + svFill(total, goal).toFixed(3) + ')';
      var bar = $id('svBarFill');
      if (bar) bar.style.transform = 'scaleX(' + (goal ? Math.min(1, total / goal) : 0).toFixed(3) + ')';
      var hint = $id('svHint');
      if (hint) hint.textContent = svHint(total, goal);
      var hero = $id('svHero');
      if (hero) hero.classList.toggle('done', done);
      var badge = $id('svDone');
      if (badge) badge.hidden = !done;
      var box = $id('svDens');
      if (box) {
        Array.prototype.forEach.call(box.querySelectorAll('.sv-den-btn'), function (b) {
          var d = +b.dataset.den, n = j.counts[d] || 0;
          b.classList.toggle('on', n > 0);
          b.setAttribute('aria-pressed', n > 0 ? 'true' : 'false');
          var badgeN = b.querySelector('.sv-count');
          if (badgeN) { badgeN.textContent = 'x' + n; badgeN.classList.toggle('on', n > 0) }
        });
      }
      var undo = $id('svUndo');
      if (undo) undo.disabled = !j.log.length;
    }

    function svHistState(j) {
      var count = $id('svHcount');
      if (count) count.textContent = j.log.length + (j.log.length === 1 ? ' action' : ' actions');
      var box = $id('svHist');
      if (!box) return;
      if (!j.log.length) box.innerHTML = '<div class="sv-hempty" id="svHEmpty">No deposits yet. Tap a bill above to start.</div>';
      else {
        var empty = $id('svHEmpty');
        if (empty && empty.parentNode) empty.parentNode.removeChild(empty);
      }
    }

    function svHistAdd(j, e) {
      var box = $id('svHist');
      if (!box) return;
      var empty = $id('svHEmpty');
      if (empty && empty.parentNode) empty.parentNode.removeChild(empty);
      box.insertAdjacentHTML('afterbegin', svHistRow(e, true));
      var rows = box.querySelectorAll('.sv-hrow');
      for (var i = SV_HIST; i < rows.length; i++) if (rows[i].parentNode) rows[i].parentNode.removeChild(rows[i]);
      var count = $id('svHcount');
      if (count) count.textContent = j.log.length + (j.log.length === 1 ? ' action' : ' actions');
    }

    /* ---------- motion accents ---------- */
    function svBumpJar() {
      var jar = $id('svJar'); if (!jar || REDUCE) return;
      jar.classList.remove('bump');
      void jar.offsetWidth;
      jar.classList.add('bump');
      setTimeout(function () { jar.classList.remove('bump') }, 520);
    }

    /* The bill leaves the button and drops into the jar: one compositor-only
       animation, then the node is removed so the DOM never grows. */
    function svDrop(el, val) {
      if (REDUCE || !el || !el.animate) return;
      var jar = $id('svJar'); if (!jar) return;
      var a = el.getBoundingClientRect(), b = jar.getBoundingClientRect();
      if (!a.width || !b.width) return;
      var fly = document.createElement('div');
      fly.className = 'sv-fly';
      fly.textContent = svFmt(val);
      var w = Math.min(78, Math.max(46, a.width * 0.62)), h = 28;
      fly.style.cssText = 'left:' + (a.left + a.width / 2 - w / 2) + 'px;top:' + (a.top + a.height / 2 - h / 2) + 'px;width:' + w + 'px;height:' + h + 'px';
      document.body.appendChild(fly);
      var dx = (b.left + b.width / 2) - (a.left + a.width / 2);
      var dy = (b.top + b.height * 0.44) - (a.top + a.height / 2);
      var anim = fly.animate([
        { transform: 'translate3d(0,0,0) scale(1) rotate(0deg)', opacity: 1 },
        { transform: 'translate3d(' + (dx * 0.42) + 'px,' + (dy * 0.28 - 42) + 'px,0) scale(.94) rotate(-8deg)', opacity: 1, offset: 0.48 },
        { transform: 'translate3d(' + dx + 'px,' + dy + 'px,0) scale(.5) rotate(12deg)', opacity: 0 }
      ], { duration: 600, easing: 'cubic-bezier(.32,.72,.3,1)' });
      anim.onfinish = function () {
        if (fly.parentNode) fly.parentNode.removeChild(fly);
        svBumpJar();
      };
    }

    function svCelebrate() {
      if (REDUCE) return;
      var hero = $id('svHero'); if (!hero) return;
      for (var i = 0; i < 9; i++) {
        (function (i) {
          var s = document.createElement('i');
          s.className = 'sv-conf';
          s.style.left = (10 + Math.random() * 80).toFixed(1) + '%';
          s.style.animationDelay = (i * 42) + 'ms';
          s.style.setProperty('--cr', (Math.random() * 220 - 110).toFixed(0) + 'deg');
          s.style.setProperty('--cy', (-16 - Math.random() * 46).toFixed(0) + 'px');
          s.addEventListener('animationend', function () { if (s.parentNode) s.parentNode.removeChild(s) });
          hero.appendChild(s);
        })(i);
      }
    }

    /* ---------- actions ---------- */
    function svDeposit(d, el) {
      var st = svStore(), j = svCur(st);
      if (!j || SV_DENS.indexOf(d) < 0) return;
      var before = svTotal(j);
      j.counts[d] = (j.counts[d] || 0) + 1;
      j.log.push({ id: uid(), d: d, at: Date.now() });
      if (j.log.length > SV_LOGMAX) j.log.splice(0, j.log.length - SV_LOGMAX);
      var after = svTotal(j);
      if (el) {
        el.classList.add('on');
        el.setAttribute('aria-pressed', 'true');
        el.classList.remove('sweep');
        void el.offsetWidth;
        el.classList.add('sweep');
        var badge = el.querySelector('.sv-count');
        if (badge) {
          badge.classList.remove('bump');
          void badge.offsetWidth;
          badge.classList.add('bump');
        }
        svDrop(el, d);
      }
      svPaint(j, true);
      svHistAdd(j, j.log[j.log.length - 1]);
      if (j.goal > 0 && before < j.goal && after >= j.goal) {
        var badgeEl = $id('svDone');
        if (badgeEl) { badgeEl.hidden = false; badgeEl.classList.remove('pop'); void badgeEl.offsetWidth; badgeEl.classList.add('pop') }
        svCelebrate();
      }
      svSaveSoon();
    }

    function svUndo() {
      var st = svStore(), j = svCur(st);
      if (!j || !j.log.length) return;
      var e = j.log.pop();
      j.counts[e.d] = Math.max(0, (j.counts[e.d] || 0) - 1);
      var row = document.querySelector('#svHist .sv-hrow');
      if (row) {
        if (REDUCE) { if (row.parentNode) row.parentNode.removeChild(row) }
        else {
          row.classList.add('out');
          setTimeout(function () { if (row.parentNode) row.parentNode.removeChild(row) }, 200);
        }
      }
      svPaint(j, true);
      svHistState(j);
      svSaveSoon();
    }

    function svSwitch(id, dir) {
      var st = svStore();
      if (!st.jars.some(function (j) { return j.id === id })) return;
      if (st.cur === id) { svShelfPaint(st); return }
      var now = Date.now();
      if (now - svSwitchAt < 130) return;
      svSwitchAt = now;
      var prev = svIndex(st, st.cur);
      st.cur = id;
      save();
      var j = svCur(st), stage = $id('svStage'), pane = $id('svPane');
      var sgn = dir || (svIndex(st, id) > prev ? 1 : -1);
      svShelfPaint(st);
      if (!stage || !pane) { render(); return }
      var undoEl = $id('svUndo'); if (undoEl) undoEl.disabled = !j.log.length;
      if (REDUCE || !pane.animate) {
        stage.innerHTML = svPane(j, st);
        svShelfPaint(st);
        return;
      }
      var out = pane.animate([
        { transform: 'translate3d(0,0,0)', opacity: 1 },
        { transform: 'translate3d(' + (-26 * sgn) + 'px,0,0)', opacity: 0 }
      ], { duration: 140, easing: 'cubic-bezier(.4,0,.7,.2)', fill: 'forwards' });
      out.onfinish = function () {
        stage.innerHTML = svPane(j, st);
        var fresh = $id('svPane');
        if (fresh && fresh.animate) fresh.animate([
          { transform: 'translate3d(' + (30 * sgn) + 'px,0,0)', opacity: .2 },
          { transform: 'translate3d(0,0,0)', opacity: 1 }
        ], { duration: 270, easing: 'cubic-bezier(.22,.9,.3,1)', fill: 'backwards' });
      };
    }

    function svShelfPaint(st) {
      st = st || svStore();
      var pills = $id('svPills');
      if (pills) {
        Array.prototype.forEach.call(pills.querySelectorAll('.sv-pill[data-svjar]'), function (p) {
          var on = p.dataset.svjar === st.cur;
          p.classList.toggle('on', on);
          if (on) p.setAttribute('aria-current', 'true'); else p.removeAttribute('aria-current');
        });
        var act = pills.querySelector('.sv-pill[data-svjar].on');
        if (act) {
          var target = act.offsetLeft - 14;
          if (Math.abs(pills.scrollLeft - target) > 4) {
            if (pills.scrollTo) pills.scrollTo({ left: target, behavior: REDUCE ? 'auto' : 'smooth' });
            else pills.scrollLeft = target;
          }
        }
      }
      var dots = $id('svDots');
      if (dots) {
        Array.prototype.forEach.call(dots.children, function (d, i) {
          d.classList.toggle('on', st.jars[i] && st.jars[i].id === st.cur);
        });
      }
    }

    function svPin(id) {
      var st = svStore();
      var j = st.jars.filter(function (x) { return x.id === id })[0];
      if (!j) return;
      st.pin = st.pin === id ? '' : id;
      save();
      var btn = document.querySelector('[data-svpin="' + id + '"]');
      if (btn) {
        var on = st.pin === id;
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        var label = btn.querySelector('span');
        if (label) label.textContent = on ? 'On Home' : 'Show on Home';
        btn.classList.remove('bump'); void btn.offsetWidth; btn.classList.add('bump');
      }
      banner(st.pin ? '\u201c' + j.name + '\u201d now shows on Home.' : 'Home goes back to your open jar.');
    }

    /* ---------- new saving sheet ---------- */
    function svSheetOpen() {
      if ($id('svSheet')) return;
      svMode = 'goal';
      var wrap = document.createElement('div');
      wrap.className = 'sv-sheet';
      wrap.id = 'svSheet';
      wrap.innerHTML =
        '<div class="sv-scrim" data-svclose="1"></div>' +
        '<div class="sv-sheetcard" role="dialog" aria-modal="true" aria-label="New saving">' +
          '<div class="sv-grab" aria-hidden="true"></div>' +
          '<div class="sv-shh"><b>New saving</b><button class="sv-shx" data-svclose="1" aria-label="Close">\u00d7</button></div>' +
          '<label class="sv-shl">Jar name<input id="svName" maxlength="28" placeholder="New Phone" autocomplete="off" enterkeyhint="done"></label>' +
          '<div class="sv-modes" role="group" aria-label="Saving mode">' +
            '<button class="sv-mode on" data-svmode="goal" aria-pressed="true">Target goal</button>' +
            '<button class="sv-mode" data-svmode="open" aria-pressed="false">No goal</button>' +
          '</div>' +
          '<div class="sv-goalwrap" id="svGoalWrap">' +
            '<label class="sv-shl">Target amount<input id="svGoal" type="number" inputmode="numeric" min="1" step="10" placeholder="10000"></label>' +
            '<div class="sv-quick">' + [1000, 5000, 10000, 30000].map(function (p) {
              return '<button type="button" data-svpre="' + p + '">' + svFmt(p) + '</button>';
            }).join('') + '</div>' +
          '</div>' +
          '<p class="sv-shtip" id="svShTip">Set the amount you are saving for. The jar cheers when you reach it.</p>' +
          '<button class="sv-create" id="svCreate">Create jar</button>' +
        '</div>';
      document.body.appendChild(wrap);
      requestAnimationFrame(function () { wrap.classList.add('in') });
      setTimeout(function () { var n = $id('svName'); if (n) { try { n.focus() } catch (e) { } } }, 280);
    }

    function svSheetClose(which) {
      var wrap = $id(which || 'svSheet');
      if (!wrap) return;
      wrap.classList.remove('in');
      setTimeout(function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap) }, 250);
    }

    function svSetMode(mode) {
      svMode = mode === 'open' ? 'open' : 'goal';
      var wrap = $id('svSheet');
      if (!wrap) return;
      Array.prototype.forEach.call(wrap.querySelectorAll('.sv-mode'), function (b) {
        var on = b.dataset.svmode === svMode;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      var g = $id('svGoalWrap');
      if (g) g.hidden = svMode !== 'goal';
      var tip = $id('svShTip');
      if (tip) tip.textContent = svMode === 'goal'
        ? 'Set the amount you are saving for. The jar cheers when you reach it.'
        : 'No target and no limit. Save whatever you can, whenever you can.';
    }

    function svCreate() {
      var st = svStore();
      if (st.jars.length >= SV_JARSMAX) { banner('That is a full shelf. ' + SV_JARSMAX + ' jars is the limit.'); return }
      var nameEl = $id('svName');
      var name = String(nameEl && nameEl.value || '').replace(/\s+/g, ' ').trim().slice(0, 28);
      if (!name) name = st.jars.length ? 'New saving' : 'My savings';
      var goal = 0;
      if (svMode === 'goal') {
        var goalEl = $id('svGoal');
        goal = svClampGoal(goalEl && goalEl.value);
        if (!(goal > 0)) {
          if (goalEl) { try { goalEl.focus() } catch (e) { } }
          banner('Enter a target amount, or switch to No goal.');
          return;
        }
      }
      var j = svJar(name, goal, {}, Date.now());
      if (!st.jars.length) st.pin = j.id;
      st.jars.push(j);
      st.cur = j.id;
      save();
      svSheetClose();
      render();
      svShelfPaint(st);
      var v = $id('view'); if (v) v.scrollTop = 0;
      banner('\u201c' + j.name + '\u201d is ready. ' + (goal ? 'Save up to ' + svFmt(goal) + '.' : 'No limit \u2014 save as much as you like.'));
    }

    /* ---------- delete a jar (asks first) ---------- */
    function svDeleteOpen(id) {
      var st = svStore(), j = st.jars.filter(function (x) { return x.id === id })[0];
      if (!j || $id('svDel')) return;
      var total = svTotal(j), acts = j.log.length;
      var wrap = document.createElement('div');
      wrap.className = 'sv-sheet';
      wrap.id = 'svDel';
      wrap.innerHTML =
        '<div class="sv-scrim" data-svclose="1"></div>' +
        '<div class="sv-sheetcard" role="dialog" aria-modal="true" aria-label="Delete jar">' +
          '<div class="sv-grab" aria-hidden="true"></div>' +
          '<div class="sv-shh"><b>Delete this jar?</b><button class="sv-shx" data-svclose="1" aria-label="Close">\u00d7</button></div>' +
          '<p class="sv-deltxt">\u201c<b>' + esc(j.name) + '</b>\u201d holds <b>' + svFmt(total) + '</b>' +
            (acts ? ' across ' + acts + ' deposit' + (acts === 1 ? '' : 's') : '') +
            '. Deleting it clears that tally and its history for good \u2014 this cannot be undone.</p>' +
          '<div class="sv-delrow">' +
            '<button class="sv-keep" data-svclose="1">Keep jar</button>' +
            '<button class="sv-delgo" data-svconf="' + j.id + '">Delete jar</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(wrap);
      requestAnimationFrame(function () { wrap.classList.add('in') });
      setTimeout(function () { var k = wrap.querySelector('.sv-keep'); if (k) { try { k.focus() } catch (e) { } } }, 280);
    }

    function svDelete(id) {
      var st = svStore(), i = svIndex(st, id);
      if (i < 0) return;
      var j = st.jars[i], acts = j.log.length;
      st.jars.splice(i, 1);
      if (st.pin === id) st.pin = '';
      if (!st.jars.length) st.cur = '';
      else if (st.cur === id) st.cur = st.jars[Math.min(i, st.jars.length - 1)].id;
      save();
      svSheetClose('svDel');
      render();
      var v = $id('view'); if (v) v.scrollTop = 0;
      banner('\u201c' + j.name + '\u201d deleted.' + (acts ? ' Its ' + acts + ' deposit' + (acts === 1 ? ' is' : 's are') + ' cleared too.' : ''));
    }

    /* ---------- Home widget + Life tile ---------- */
    function svWidgetHTML() {
      var st = svStore(), j = svPinned(st);
      if (!j) {
        return '<button class="sv-w" data-svopen="1"><span class="sv-jarwrap">' + jarHTML(0.05, true) + '</span>' +
          '<span class="sv-wt"><b>Savings jar</b><small>Start a jar and watch it fill up</small></span>' +
          '<span class="sv-wchev" aria-hidden="true">\u203a</span></button>';
      }
      var total = svTotal(j), goal = j.goal, done = goal > 0 && total >= goal;
      var pct = goal ? Math.min(100, Math.round(total / goal * 100)) : 0;
      var sub = goal
        ? svFmt(total) + ' of ' + svFmt(goal) + (done ? ' \u00b7 goal reached' : ' \u00b7 ' + pct + '%')
        : svFmt(total) + ' saved \u00b7 no limit';
      return '<button class="sv-w" data-svopen="1"><span class="sv-jarwrap">' + jarHTML(svFill(total, goal), true) + '</span>' +
        '<span class="sv-wt"><b>' + esc(j.name) + '</b><small>' + esc(sub) + '</small>' +
        (goal ? '<span class="sv-wp"><i style="transform:scaleX(' + (pct / 100).toFixed(3) + ')"></i></span>' : '') +
        '</span><span class="sv-wchev" aria-hidden="true">\u203a</span></button>';
    }
    window.svWidgetHTML = svWidgetHTML;

    function svTile() {
      var st = svStore(), j = svPinned(st);
      var sub = !j ? 'Start a jar'
        : j.goal ? svFmt(svTotal(j)) + ' of ' + svFmt(j.goal)
        : svFmt(svTotal(j)) + ' saved';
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

    /* ---------- gesture: swipe the card ---------- */
    document.addEventListener('pointerdown', function (e) {
      svTouch = null;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var stage = e.target.closest && e.target.closest('#svStage');
      if (!stage) return;
      svTouch = { x: e.clientX, y: e.clientY, t: Date.now() };
    }, true);
    document.addEventListener('pointermove', function (e) {
      if (!svTouch) return;
      if (Math.abs(e.clientY - svTouch.y) > Math.abs(e.clientX - svTouch.x) + 6) svTouch = null;
    }, true);
    document.addEventListener('pointercancel', function () { svTouch = null }, true);
    document.addEventListener('pointerup', function (e) {
      if (!svTouch) return;
      var dx = e.clientX - svTouch.x, dy = e.clientY - svTouch.y, dt = Date.now() - svTouch.t;
      svTouch = null;
      if (Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(dy) * 1.4 || dt > 1400) return;
      var st = svStore();
      if (st.jars.length < 2) return;
      var i = svIndex(st, st.cur), n = st.jars.length;
      if (i < 0) return;
      svSwipeAt = Date.now();
      svSwitch(st.jars[(i + (dx < 0 ? 1 : n - 1)) % n].id, dx < 0 ? 1 : -1);
    }, true);

    /* ---------- clicks ---------- */
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-svopen],[data-svtap],[data-svundo],[data-svjar],[data-svpin],[data-svdel],[data-svconf],[data-svnewsheet],[data-svclose],[data-svmode],[data-svpre],#svCreate');
      if (!b) return;
      var d = b.dataset || {};
      if (d.svopen !== undefined) {
        e.preventDefault(); e.stopPropagation();
        tab = 'life'; hv = 'savings'; L = null; render();
        var v = $id('view'); if (v) v.scrollTop = 0;
        return;
      }
      if (d.svtap !== undefined) {
        if (Date.now() - svSwipeAt < 420) return;
        e.preventDefault(); e.stopPropagation();
        svDeposit(+d.svtap, b);
        return;
      }
      if (d.svundo !== undefined) {
        e.preventDefault(); e.stopPropagation();
        svUndo();
        return;
      }
      if (d.svjar) {
        e.preventDefault(); e.stopPropagation();
        svSwitch(d.svjar);
        return;
      }
      if (d.svpin) {
        e.preventDefault(); e.stopPropagation();
        svPin(d.svpin);
        return;
      }
      if (d.svdel) {
        e.preventDefault(); e.stopPropagation();
        svDeleteOpen(d.svdel);
        return;
      }
      if (d.svconf) {
        e.preventDefault(); e.stopPropagation();
        svDelete(d.svconf);
        return;
      }
      if (d.svnewsheet !== undefined) {
        e.preventDefault(); e.stopPropagation();
        svSheetOpen();
        return;
      }
      if (d.svclose !== undefined) {
        e.preventDefault(); e.stopPropagation();
        var sheetEl = b.closest && b.closest('.sv-sheet');
        svSheetClose(sheetEl && sheetEl.id === 'svDel' ? 'svDel' : 'svSheet');
        return;
      }
      if (d.svmode) {
        e.preventDefault(); e.stopPropagation();
        svSetMode(d.svmode);
        return;
      }
      if (d.svpre !== undefined) {
        e.preventDefault(); e.stopPropagation();
        var inp = $id('svGoal');
        if (inp) { inp.value = d.svpre; try { inp.focus() } catch (x) { } }
        return;
      }
      if (b.id === 'svCreate') {
        e.preventDefault(); e.stopPropagation();
        svCreate();
        return;
      }
    });

    document.addEventListener('keydown', function (e) {
      var which = $id('svDel') ? 'svDel' : ($id('svSheet') ? 'svSheet' : '');
      if (!which) return;
      if (e.key === 'Escape') { e.preventDefault(); svSheetClose(which); return }
      if (which === 'svDel') return;
      if (e.key === 'Enter') {
        var el = e.target;
        if (el && (el.id === 'svName' || el.id === 'svGoal')) { e.preventDefault(); svCreate() }
      }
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
