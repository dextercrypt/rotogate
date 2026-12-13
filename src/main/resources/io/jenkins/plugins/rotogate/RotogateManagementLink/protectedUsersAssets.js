/*
 * Protected Users page behaviour: row toggle, live badge count, search filter,
 * and relative-timestamp rendering.
 * Loaded as a Jenkins adjunct: <st:adjunct includes="io.jenkins.plugins.rotogate.RotogateManagementLink.protectedUsersAssets"/>
 * Externalised from protectedUsers.jelly's inline <script> for CSP compliance (Jenkins hosting).
 * rgFilterUsers / rgClearFilter are referenced by on* handlers in the jelly, so they are
 * exposed on window. Adjuncts load in <head>, so DOM access is deferred until DOMContentLoaded.
 */
(function () {
  function init() {

    document.querySelectorAll('#userList input[name="protectedUsers"]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        var row = chk.closest('.rg-user-row');
        if (row) {
          row.classList.toggle('rg-user-row--on', chk.checked);
          row.dataset.protected = chk.checked ? 'true' : 'false';
        }
        refreshBadge();
        document.getElementById('changeIndicator').style.display = '';
      });
    });

    function refreshBadge() {
      var all     = document.querySelectorAll('#userList input[name="protectedUsers"]');
      var checked = 0;
      all.forEach(function (c) { if (c.checked) checked++; });
      var el = document.getElementById('protectedBadge');
      if (el) el.textContent = checked + ' of ' + all.length + ' protected';
    }

    window.rgFilterUsers = function (query) {
      var q = query.toLowerCase().trim();
      var rows = document.querySelectorAll('#userList .rg-user-row');
      var visible = 0;
      rows.forEach(function (row) {
        var match = !q || (row.dataset.uid || '').toLowerCase().indexOf(q) >= 0
                        || (row.dataset.name || '').toLowerCase().indexOf(q) >= 0;
        row.style.display = match ? '' : 'none';
        if (match) visible++;
      });
      document.getElementById('noMatch').style.display = (visible === 0 && q.length > 0) ? '' : 'none';
      document.getElementById('clearFilter').style.display = q.length > 0 ? '' : 'none';
    };

    window.rgClearFilter = function () {
      document.getElementById('userFilter').value = '';
      rgFilterUsers('');
    };

    document.querySelectorAll('.rg-reltime').forEach(function (el) {
      var iso = el.dataset.iso;
      if (!iso) return;
      try {
        var days = Math.floor((Date.now() - new Date(iso)) / 86400000);
        var txt = days === 0 ? 'Today'
                : days === 1 ? 'Yesterday'
                : days < 30  ? days + 'd ago'
                : days < 365 ? Math.floor(days / 30) + 'mo ago'
                :              Math.floor(days / 365) + 'y ago';
        el.textContent = 'Last login: ' + txt;
      } catch (_) {}
    });

    // ── Search filter controls (replaces inline on* attributes for CSP) ──
    var userFilter = document.getElementById('userFilter');
    if (userFilter) {
      userFilter.addEventListener('input', function() {
        rgFilterUsers(this.value);
      });
    }
    var clearFilterBtn = document.getElementById('clearFilter');
    if (clearFilterBtn) clearFilterBtn.addEventListener('click', rgClearFilter);

    refreshBadge();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
