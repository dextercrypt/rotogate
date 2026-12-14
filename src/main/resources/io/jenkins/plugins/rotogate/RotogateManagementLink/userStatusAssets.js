/*
 * userStatus.jelly behaviour: search/filter, kebab menus, delete/mark modals, tooltips, stats.
 * Externalised from the inline <script> for CSP compliance (Jenkins hosting).
 * Loaded via <st:adjunct includes="io.jenkins.plugins.rotogate.RotogateManagementLink.userStatusAssets"/>.
 * Functions below are referenced by inline on* handlers in the jelly, so they stay global;
 * only the load-time setup runs inside the DOMContentLoaded guard (adjuncts load in <head>).
 */
var _ft = 'all', _fs = 'all';

// ── Filter ──────────────────────────────────────────────────────────
function usFilter() {
  var q = (document.getElementById('usQ').value || '').toLowerCase();
  var rows = document.querySelectorAll('#usTbody .us-row');
  var n = 0;
  rows.forEach(function(r) {
    var dsMatch = _fs === 'all'
               || (_fs === 'pending'  && r.dataset.pending === 'true')
               || (_fs === 'stale'    && r.dataset.stale === 'true')
               || (_fs !== 'stale' && _fs !== 'pending' && r.dataset.ds === _fs);
    var show = (!q || (r.dataset.q || '').toLowerCase().includes(q))
            && (_ft === 'all' || r.dataset.prov === _ft)
            && dsMatch;
    r.style.display = show ? '' : 'none';
    if (show) n++;
  });
  document.getElementById('usEmpty').style.display = n === 0 ? '' : 'none';
  // Re-paginate the filtered set (paginator pages only rows the filter left visible).
  var tbody = document.getElementById('usTbody');
  if (window.RGPaginate && tbody) RGPaginate.refresh(tbody.closest('table'));
}

function usSetFilter(fg, fv, btn) {
  if (fg === 'type')   _ft = fv;
  if (fg === 'status') _fs = fv;
  document.querySelectorAll('[data-fg="' + fg + '"]').forEach(function(b) {
    b.classList.toggle('us-pill-on', b === btn);
  });
  usFilter();
}

// ── Row click → detail (ignore the actions cell / open dropdown) ─────
function usOpen(e, uid) {
  if (e.target.closest('.js-us-stop') || e.target.closest('.jenkins-dropdown')) return;
  window.location.href = 'userOverview?userId=' + encodeURIComponent(uid);
}

// ── Pending-deletion info modal ──────────────────────────────────────
function usPDClose() {
  document.getElementById('usPDModal').style.display = 'none';
}

// ── Delete modal ─────────────────────────────────────────────────────
// ── Mark / Unmark for deletion ───────────────────────────────────────
// Build the hidden form with property assignment (never innerHTML), so a userId
// containing HTML metacharacters can't break out and inject markup/script.
function usPostDeletionForm(action, btn) {
  var f = document.createElement('form');
  f.method = 'post'; f.action = action; f.style.display = 'none';
  function hidden(name, val) {
    var i = document.createElement('input');
    i.type = 'hidden'; i.name = name; i.value = (val == null ? '' : val);
    return i;
  }
  f.appendChild(hidden('userId', btn.dataset.userid));
  f.appendChild(hidden('from', 'userStatus'));
  f.appendChild(hidden(document.head.dataset.crumbHeader, document.head.dataset.crumbValue));
  document.body.appendChild(f); f.submit();
}

function usMark(btn)   { usPostDeletionForm('markForDeletion', btn); }
function usUnmark(btn) { usPostDeletionForm('unmarkForDeletion', btn); }

function usDelete(btn) {
  var uid = btn.dataset.userid;
  document.getElementById('usDName').textContent  = uid;
  document.getElementById('usDHint').textContent  = uid;
  document.getElementById('usDUser').value        = uid;
  document.getElementById('usDInput').value       = '';
  document.getElementById('usDBtn').disabled      = true;
  var modal = document.getElementById('usDModal');
  modal.style.display = 'flex';
  document.getElementById('usDBtn').onclick = function() {
    usCloseD();
    // Programmatic submit() bypasses Jenkins' crumb.js, so attach the crumb here.
    var form = document.getElementById('usDForm');
    var crumb = document.createElement('input');
    crumb.type = 'hidden';
    crumb.name = document.head.dataset.crumbHeader;
    crumb.value = document.head.dataset.crumbValue;
    form.appendChild(crumb);
    form.submit();
  };
  setTimeout(function() { document.getElementById('usDInput').focus(); }, 80);
}

function usCloseD() {
  document.getElementById('usDModal').style.display = 'none';
  document.getElementById('usDInput').value  = '';
  document.getElementById('usDBtn').disabled = true;
}

function usDCheck() {
  document.getElementById('usDBtn').disabled =
    document.getElementById('usDInput').value !== document.getElementById('usDUser').value;
}

// ── Init (load-time DOM wiring) ──────────────────────────────────────
function usInit() {
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') { usCloseD(); usPDClose(); }
  });

  // ── Event wiring (was inline on* handlers; moved here for CSP) ────────
  var q = document.getElementById('usQ');
  if (q) q.addEventListener('input', usFilter);

  document.querySelectorAll('.us-pill[data-fg]').forEach(function(btn) {
    btn.addEventListener('click', function() {
      usSetFilter(this.dataset.fg, this.dataset.fv, this);
    });
  });

  document.querySelectorAll('#usTbody .us-row').forEach(function(row) {
    row.addEventListener('click', function(e) { usOpen(e, this.dataset.uid); });
  });

  // The overflow-menu items are cloned into an overlay when the dropdown opens,
  // so wire the actions by delegation rather than binding the template nodes.
  document.addEventListener('click', function(e) {
    var mark = e.target.closest('.js-us-mark');
    if (mark) { usMark(mark); return; }
    var unmark = e.target.closest('.js-us-unmark');
    if (unmark) { usUnmark(unmark); return; }
    var del = e.target.closest('.js-us-delete');
    if (del) { usDelete(del); return; }
  });

  var dModal = document.getElementById('usDModal');
  if (dModal) dModal.addEventListener('click', function(e) { if (e.target === this) usCloseD(); });
  var dInput = document.getElementById('usDInput');
  if (dInput) dInput.addEventListener('input', usDCheck);
  var dCancel = document.getElementById('usDCancel');
  if (dCancel) dCancel.addEventListener('click', usCloseD);

  var pdModal = document.getElementById('usPDModal');
  if (pdModal) pdModal.addEventListener('click', function(e) { if (e.target === this) usPDClose(); });
  var pdOk = document.getElementById('usPDOk');
  if (pdOk) pdOk.addEventListener('click', usPDClose);

  // Pending-deletion info modal
  var params = new URLSearchParams(window.location.search);
  if (params.get('info') === 'pendingDeletion') {
    document.getElementById('usPDModal').style.display = 'flex';
  }

  // Summary counts
  var rows = document.querySelectorAll('#usTbody .us-row');
  var tot = rows.length, act = 0, ina = 0, entra = 0, stale = 0;
  rows.forEach(function(r) {
    var ds = r.dataset.ds || '', p = r.dataset.prov || '';
    if (ds === 'active') act++; else ina++;
    if (p !== 'NATIVE') entra++;
    if (r.dataset.stale === 'true') stale++;
  });
  document.getElementById('sTotal').textContent    = tot;
  document.getElementById('sActive').textContent   = act;
  document.getElementById('sInactive').textContent = ina;
  document.getElementById('sEntra').textContent    = entra;
  document.getElementById('sStale').textContent    = stale;
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', usInit);
} else {
  usInit();
}
