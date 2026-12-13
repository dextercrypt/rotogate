/*
 * userDetail.jelly behaviour: temp-password copy, Grant/Edit access drawer, custom
 * permission picker, approver chips, and the scope-picker modal.
 * Externalised from two inline <script> blocks for CSP compliance (Jenkins hosting).
 * Loaded via <st:adjunct includes="io.jenkins.plugins.rotogate.RotogateManagementLink.userDetailAssets"/>.
 * Functions below are referenced by inline on* handlers in the jelly, so they stay global.
 * Server values that used to be inlined via Jelly EL (global-admin flag, suggest-approvers
 * URL, scope-item JSON) now come from #udxBootstrap data-* attributes, read in init();
 * other load-time DOM work also runs in init() (adjuncts load in <head>).
 */

// ── Temp-password modal copy button ─────────────────────────────────
function copyTmpPwd(e) {
  var btn = e.currentTarget;
  var pwd = document.getElementById('tmpPwdVal').textContent.trim();
  navigator.clipboard.writeText(pwd).then(function() {
    btn.textContent = 'Copied!';
    setTimeout(function() { btn.textContent = 'Copy'; }, 2000);
  });
}

// ── Grant / Edit access drawer ──────────────────────────────────────
var udxUserIsGlobalAdmin = false;  // set from #udxBootstrap in init()
var udxConflictConfirmed = false;
var udxIsEdit    = false;   // is the drawer in edit (vs add) mode
var udxGrantWhat = 'role';  // 'role' | 'custom'
var udxPermMeta  = {};      // permId -> {name, group, short}

function udxEsc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

function udxConflictCancel() {
  document.getElementById('udxConflictModal').style.display = 'none';
}
function udxConflictProceed() {
  document.getElementById('udxConflictModal').style.display = 'none';
  udxConflictConfirmed = true;
  document.querySelector('form[name="udxGrantForm"]').submit();
}

// ── open / close ────────────────────────────────────────────────────
function udxOpenDrawer() {
  document.getElementById('udxDrawer').setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  document.addEventListener('keydown', udxDrawerKey);
  udxUpdateSummary();
}
function udxCloseDrawer() {
  document.getElementById('udxDrawer').setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  document.removeEventListener('keydown', udxDrawerKey);
}
function udxDrawerKey(e) { if (e.key === 'Escape') udxCloseDrawer(); }

// ── ADD ─────────────────────────────────────────────────────────────
function udxShowAdd() {
  udxIsEdit = false;
  udxConflictConfirmed = false;
  document.querySelector('form[name="udxGrantForm"]').action = 'grantAssignment';
  document.getElementById('udxDrawerTitle').textContent = 'Grant access';
  document.getElementById('udxSubmitBtn').textContent   = 'Grant access';

  document.getElementById('udxScopeChoose').style.display = '';
  document.getElementById('udxScopeFixed').style.display  = 'none';
  document.querySelectorAll('input[name="scopeType"]').forEach(function(r){ r.checked = r.value === 'global'; });
  udxScopeClearFn();
  udxScopeChange('global');

  var hasRoles = document.getElementById('udxRoleSelect').querySelector('option:not([hidden])') != null;
  udxSetMode(hasRoles ? 'role' : 'custom');
  document.querySelectorAll('#udxCustomPerms .udx-perm-cb').forEach(function(cb){ cb.checked = false; });
  udxPermChanged();

  document.getElementById('udxExpiresAt').value = '';
  udxUpdateExpiryHint('', 'udxExpiryHint');

  document.querySelectorAll('input[name="accessType"]').forEach(function(r){ r.checked = r.value === 'STANDING'; });
  udxClearChips('udxApproverChips', 'udxApprovers');
  document.getElementById('udxMaxDuration').value = 4;
  document.getElementById('udxApprovalTimeout').value = 4;
  udxAccessTypeChange('STANDING');

  udxOpenDrawer();
}

// ── EDIT ────────────────────────────────────────────────────────────
function udxShowEdit(scope, scopeDisplay, roleId, customPermsArr, expiresAt, accessType, approverGroup, maxDuration, approvalTimeout) {
  udxIsEdit = true;
  udxConflictConfirmed = true; // edits never trip the global-admin conflict guard
  document.querySelector('form[name="udxGrantForm"]').action = 'editAssignment';
  document.getElementById('udxDrawerTitle').textContent = 'Edit access';
  document.getElementById('udxSubmitBtn').textContent   = 'Save changes';

  // Scope is fixed in edit mode.
  document.getElementById('udxScopeChoose').style.display = 'none';
  document.getElementById('udxScopeFixed').style.display  = '';
  document.getElementById('udxEditScopeDisplay').textContent = scopeDisplay || scope;
  var sv = document.getElementById('udxScopeValue');
  sv.value = scope; sv.setAttribute('name', 'scope');
  document.getElementById('udxScopeGlobal').removeAttribute('name');
  document.getElementById('udxScopeInputs').innerHTML = '';  // edit submits the single fixed scope only
  document.getElementById('udxAccessTypeSection').style.display = ''; // edit = scoped item

  var isCustom = (roleId === 'CUSTOM');
  if (isCustom) {
    udxSetMode('custom');
    document.querySelectorAll('#udxCustomPerms .udx-perm-cb').forEach(function(cb){
      cb.checked = Array.isArray(customPermsArr) && customPermsArr.indexOf(cb.value) >= 0;
    });
    udxPermChanged();
  } else {
    udxSetMode('role');
    var sel = document.getElementById('udxRoleSelect');
    for (var i = 0; i < sel.options.length; i++) {
      if (sel.options[i].value === roleId) { sel.selectedIndex = i; break; }
    }
    udxRoleChange();
  }

  var dateInput = document.getElementById('udxExpiresAt');
  dateInput.value = expiresAt ? expiresAt.substring(0, 10) : '';
  udxUpdateExpiryHint(dateInput.value, 'udxExpiryHint');

  var isJit = accessType === 'JIT';
  document.querySelectorAll('input[name="accessType"]').forEach(function(r){ r.checked = r.value === (isJit ? 'JIT' : 'STANDING'); });
  udxClearChips('udxApproverChips', 'udxApprovers');
  if (approverGroup) {
    approverGroup.split(',').forEach(function(a){ var t = a.trim(); if (t) udxChipAdd(t, 'udxApproverChips', 'udxApprovers'); });
  }
  document.getElementById('udxMaxDuration').value = maxDuration || 4;
  document.getElementById('udxApprovalTimeout').value = approvalTimeout || 4;
  udxAccessTypeChange(isJit ? 'JIT' : 'STANDING');

  udxOpenDrawer();
}

// ── what to grant: role vs custom ──────────────────────────────────
function udxSetMode(mode) {
  udxGrantWhat = mode;
  var sel = document.getElementById('udxRoleSelect');
  document.getElementById('udxModeRole').classList.toggle('is-active', mode === 'role');
  document.getElementById('udxModeCustom').classList.toggle('is-active', mode === 'custom');
  if (mode === 'custom') {
    sel.value = 'CUSTOM';
    document.getElementById('udxRoleRow').style.display = 'none';
    document.getElementById('udxCustomPerms').style.display = '';
    udxPermChanged();
  } else {
    if (sel.value === 'CUSTOM') {
      var first = sel.querySelector('option:not([hidden])');
      if (first) sel.value = first.value;
    }
    document.getElementById('udxRoleRow').style.display = '';
    document.getElementById('udxCustomPerms').style.display = 'none';
    udxRoleChange();
  }
  udxUpdateSummary();
}

// ── role preview ───────────────────────────────────────────────────
function udxRoleChange() {
  var sel = document.getElementById('udxRoleSelect');
  var opt = sel.options[sel.selectedIndex];
  var box = document.getElementById('udxRolePreview');
  box.innerHTML = '';
  if (!opt || opt.value === 'CUSTOM') { udxUpdateSummary(); return; }
  var ids = [];
  try { ids = JSON.parse(opt.getAttribute('data-perms') || '[]'); } catch (e) { ids = []; }
  if (!ids.length) {
    box.innerHTML = '<div class="udx-pv-empty">This role has no permissions.</div>';
    udxUpdateSummary(); return;
  }
  var groups = {}, order = [];
  ids.forEach(function(id) {
    var m = udxPermMeta[id];
    var g  = m ? (m.group || 'Other') : 'Other';
    var nm = m ? m.name : id;
    if (!groups[g]) { groups[g] = []; order.push(g); }
    groups[g].push(nm);
  });
  var head = document.createElement('div');
  head.className = 'udx-pv-gname';
  head.textContent = 'This role grants ' + ids.length + ' permission' + (ids.length === 1 ? '' : 's');
  box.appendChild(head);
  order.forEach(function(g) {
    var wrap  = document.createElement('div'); wrap.className = 'udx-pv-grp';
    var gn    = document.createElement('div'); gn.className = 'udx-pv-gname'; gn.textContent = g;
    var chips = document.createElement('div'); chips.className = 'udx-pv-chips';
    groups[g].forEach(function(nm) {
      var c = document.createElement('span'); c.className = 'udx-pv-chip'; c.textContent = nm; chips.appendChild(c);
    });
    wrap.appendChild(gn); wrap.appendChild(chips); box.appendChild(wrap);
  });
  udxUpdateSummary();
}

// ── custom permission picker ───────────────────────────────────────
function udxPermFilterFn(q) {
  var lq = (q || '').toLowerCase().trim();
  document.querySelectorAll('#udxPickBox .udx-pgroup').forEach(function(grp) {
    var any = false;
    grp.querySelectorAll('.udx-perm').forEach(function(lbl) {
      var cb = lbl.querySelector('.udx-perm-cb');
      var hay = ((cb.getAttribute('data-name') || '') + ' ' + (cb.getAttribute('data-short') || '') + ' ' + cb.value).toLowerCase();
      var match = !lq || hay.indexOf(lq) >= 0;
      lbl.classList.toggle('udx-nomatch', !match);
      if (match) any = true;
    });
    grp.classList.toggle('udx-nomatch', !any);
    if (lq && any) grp.setAttribute('open', 'open');
  });
}
function udxToggleGroup(ev, el) {
  ev.preventDefault(); ev.stopPropagation();
  var grp = el.closest('.udx-pgroup');
  var cbs = Array.prototype.slice.call(grp.querySelectorAll('.udx-perm:not(.udx-nomatch) .udx-perm-cb'));
  var allOn = cbs.length > 0 && cbs.every(function(cb){ return cb.checked; });
  cbs.forEach(function(cb){ cb.checked = !allOn; });
  udxPermChanged();
}
function udxPermChanged() {
  var checked = Array.prototype.slice.call(document.querySelectorAll('#udxCustomPerms .udx-perm-cb:checked'));
  var countEl = document.getElementById('udxPermCount');
  if (countEl) countEl.textContent = checked.length + ' selected';
  var strip = document.getElementById('udxSelChips');
  if (strip) {
    strip.innerHTML = '';
    if (!checked.length) {
      strip.style.display = 'none';
    } else {
      strip.style.display = '';
      checked.forEach(function(cb) {
        var chip = document.createElement('span'); chip.className = 'udx-selchip';
        // Qualify with the group so repeated names (Configure/Read/Build exist
        // under Job, Agent, View...) are told apart in the selected list.
        var grp  = cb.getAttribute('data-group');
        var nm   = cb.getAttribute('data-name') || cb.value;
        var lbl  = document.createElement('span');
        if (grp) {
          var gpart = document.createElement('span'); gpart.className = 'udx-selchip__grp'; gpart.textContent = grp + ' ';
          var npart = document.createElement('span'); npart.textContent = nm;
          lbl.appendChild(gpart); lbl.appendChild(npart);
        } else {
          lbl.textContent = nm;
        }
        var x    = document.createElement('button'); x.type = 'button'; x.innerHTML = '&#10005;';
        x.onclick = function(){ cb.checked = false; udxPermChanged(); };
        chip.appendChild(lbl); chip.appendChild(x); strip.appendChild(chip);
      });
    }
  }
  document.querySelectorAll('#udxPickBox .udx-pgroup').forEach(function(grp){
    var cbs   = Array.prototype.slice.call(grp.querySelectorAll('.udx-perm-cb'));
    var allOn = cbs.length > 0 && cbs.every(function(c){ return c.checked; });
    var sa    = grp.querySelector('.udx-selall');
    if (sa) sa.textContent = allOn ? 'Clear all' : 'Select all';
  });
  udxUpdateSummary();
}

// ── live summary line ──────────────────────────────────────────────
function udxUpdateSummary() {
  var el = document.getElementById('udxSummary');
  if (!el) return;
  var scopeTxt;
  if (udxIsEdit) {
    scopeTxt = document.getElementById('udxEditScopeDisplay').textContent || 'this item';
  } else {
    var st = document.querySelector('input[name="scopeType"]:checked');
    if (st && st.value === 'item') {
      var n = udxSelected.length;
      scopeTxt = n === 0 ? '(no item selected yet)'
               : (n === 1 ? udxSelected[0].path : (n + ' items'));
    } else {
      scopeTxt = 'all of Jenkins';
    }
  }
  var whatTxt;
  if (udxGrantWhat === 'custom') {
    var n = document.querySelectorAll('#udxCustomPerms .udx-perm-cb:checked').length;
    whatTxt = '<b>' + n + '</b> custom permission' + (n === 1 ? '' : 's');
  } else {
    var sel = document.getElementById('udxRoleSelect');
    var opt = sel.options[sel.selectedIndex];
    whatTxt = (opt && opt.value !== 'CUSTOM') ? ('the <b>' + udxEsc(opt.value) + '</b> role') : 'a role';
  }
  var atTxt = '';
  var st2 = document.querySelector('input[name="scopeType"]:checked');
  var scoped = udxIsEdit || (st2 && st2.value === 'item');
  if (scoped) {
    var at = document.querySelector('input[name="accessType"]:checked');
    atTxt = (at && at.value === 'JIT') ? ', <b>JIT</b>' : ', standing';
  }
  var exp = document.getElementById('udxExpiresAt').value;
  var expTxt = exp ? (', expires ' + udxEsc(exp)) : ', no expiry';
  el.innerHTML = 'Granting ' + whatTxt + ' on <b>' + udxEsc(scopeTxt) + '</b>' + atTxt + expTxt + '.';
}

function udxAccessTypeChange(val) {
  document.getElementById('udxJitFields').style.display = val === 'JIT' ? '' : 'none';
  udxUpdateSummary();
}

// ── Approver chip input ──────────────────────────────────────────────
var udxApproverXhr = null;
var udxSuggestBase = '';  // set from #udxBootstrap in init()

function udxChipAdd(value, chipsId, hiddenId) {
  if (!value || !value.trim()) return;
  var v = value.trim();
  var hidden = document.getElementById(hiddenId);
  var existing = hidden.value ? hidden.value.split(',').map(function(s){return s.trim();}) : [];
  if (existing.indexOf(v) >= 0) return; // no duplicates
  existing.push(v);
  hidden.value = existing.join(',');
  var chips = document.getElementById(chipsId);
  var chip = document.createElement('span');
  chip.style.cssText = 'display:inline-flex;align-items:center;gap:4px;padding:2px 8px 2px 10px;background:var(--rg-info-bg);color:var(--rg-info-fg);border-radius:12px;font-size:0.78em;font-weight:600;';
  // Build with DOM APIs (textContent / addEventListener), never innerHTML+onclick, so a
  // chip value containing quotes or angle brackets can't inject markup or break out of
  // the handler attribute.
  var chipLabel = document.createElement('span');
  chipLabel.textContent = v;
  var chipBtn = document.createElement('button');
  chipBtn.type = 'button';
  chipBtn.style.cssText = 'border:none;background:none;cursor:pointer;color:var(--rg-info-fg);font-size:0.9em;padding:0 0 0 2px;line-height:1;';
  chipBtn.innerHTML = '&#10005;';
  chipBtn.addEventListener('click', function() { udxChipRemove(v, chipsId, hiddenId); });
  chip.appendChild(chipLabel);
  chip.appendChild(chipBtn);
  chips.appendChild(chip);
  udxUpdateChipValidation(chipsId, hiddenId);
}

function udxChipRemove(value, chipsId, hiddenId) {
  var hidden = document.getElementById(hiddenId);
  var existing = hidden.value ? hidden.value.split(',').map(function(s){return s.trim();}) : [];
  hidden.value = existing.filter(function(s){return s !== value;}).join(',');
  var chips = document.getElementById(chipsId);
  chips.innerHTML = '';
  hidden.value.split(',').forEach(function(v) { if (v.trim()) udxChipAdd(v.trim(), chipsId, hiddenId); });
  // Re-add chips (simpler than finding the right chip element)
  // Actually, we already cleared chips, so re-render from hidden value
  // But we just added them above in the forEach... wait, udxChipAdd also sets hidden.value.
  // The trick: clear hidden first, then re-add.
  hidden.value = '';
  chips.innerHTML = '';
  existing.filter(function(s){return s.trim() && s.trim() !== value;}).forEach(function(v) {
    udxChipAdd(v.trim(), chipsId, hiddenId);
  });
  udxUpdateChipValidation(chipsId, hiddenId);
}

function udxClearChips(chipsId, hiddenId) {
  document.getElementById(chipsId).innerHTML = '';
  document.getElementById(hiddenId).value = '';
  udxUpdateChipValidation(chipsId, hiddenId);
}

function udxUpdateChipValidation(chipsId, hiddenId) {
  var hidden = document.getElementById(hiddenId);
  var count = hidden.value ? hidden.value.split(',').filter(function(s){return s.trim();}).length : 0;
  var validId = hiddenId.replace('Approvers','ApproverValidation');
  var valid = document.getElementById(validId);
  if (valid) valid.style.display = count < 2 && count > 0 ? '' : 'none';
}

function udxChipKeydown(event, inputId, dropId, chipsId, hiddenId) {
  if (event.key === 'Enter' || event.key === ',') {
    event.preventDefault();
    var input = document.getElementById(inputId);
    var v = input.value.trim().replace(/,$/, '');
    if (v) { udxChipAdd(v, chipsId, hiddenId); input.value = ''; }
    var drop = document.getElementById(dropId);
    if (drop) drop.style.display = 'none';
  }
}

function udxChipSearch(q, dropId, chipsId, hiddenId) {
  var drop = document.getElementById(dropId);
  if (!q.trim()) { drop.style.display = 'none'; return; }
  if (udxApproverXhr) udxApproverXhr.abort();
  udxApproverXhr = new XMLHttpRequest();
  var url = udxSuggestBase + '?q=' + encodeURIComponent(q);
  udxApproverXhr.open('GET', url, true);
  udxApproverXhr.onload = function() {
    if (udxApproverXhr.status !== 200) { drop.style.display = 'none'; return; }
    var users;
    try { users = JSON.parse(udxApproverXhr.responseText); } catch(e) { drop.style.display = 'none'; return; }
    if (!users || !users.length) { drop.style.display = 'none'; return; }
    drop.innerHTML = '';
    users.forEach(function(u) {
      var isGroup = u.type === 'group';
      var row = document.createElement('div');
      row.className = 'udx-suggest-row';
      var icon = document.createElement('span');
      icon.className = 'udx-suggest-icon';
      icon.innerHTML = isGroup
        ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>'
        : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
      icon.style.color = isGroup ? '#7c3aed' : 'var(--blue)';
      icon.style.flexShrink = '0';
      row.appendChild(icon);
      var text = document.createElement('div');
      text.style.cssText = 'display:flex;flex-direction:column;gap:1px;min-width:0;';
      var nameEl = document.createElement('span');
      nameEl.className = 'udx-suggest-id';
      nameEl.textContent = u.id;
      text.appendChild(nameEl);
      if (u.displayName) {
        var dn = document.createElement('span');
        dn.className = 'udx-suggest-dn';
        dn.textContent = u.displayName;
        text.appendChild(dn);
      }
      row.appendChild(text);
      var chipEl = document.createElement('span');
      chipEl.className = 'udx-suggest-chip';
      chipEl.textContent = isGroup ? 'group' : 'user';
      chipEl.style.background = isGroup ? 'color-mix(in srgb, #7c3aed 13%, transparent)' : 'var(--rg-info-bg)';
      chipEl.style.color      = isGroup ? '#7c3aed' : 'var(--rg-info-fg)';
      row.appendChild(chipEl);
      row.onmousedown = function() {
        var inputEl = drop.previousElementSibling;
        udxChipAdd(u.id, chipsId, hiddenId);
        if (inputEl) inputEl.value = '';
        drop.style.display = 'none';
      };
      drop.appendChild(row);
    });
    drop.style.display = '';
  };
  udxApproverXhr.send();
}
function udxUpdateExpiryHint(val, hintId) {
  var hint = document.getElementById(hintId);
  if (!hint) return;
  if (!val) { hint.textContent = 'No expiry - access stays until revoked.'; hint.style.color = ''; return; }
  var d = new Date(val + 'T00:00:00');
  var opts = { year:'numeric', month:'long', day:'numeric' };
  hint.textContent = 'Access will be revoked after ' + d.toLocaleDateString(undefined, opts) + '.';
  hint.style.color = '';
}

function udxScopeChange(val) {
  var itemDiv    = document.getElementById('udxItemInput');
  var scopeVal   = document.getElementById('udxScopeValue');
  var globalHid  = document.getElementById('udxScopeGlobal');
  var atSection  = document.getElementById('udxAccessTypeSection');
  scopeVal.removeAttribute('name');  // add mode submits via the injected #udxScopeInputs
  if (val === 'item') {
    itemDiv.style.display = '';
    globalHid.removeAttribute('name');
    udxApplyScopeInputs();           // (re)build hidden scope inputs from the current selection
    if (atSection) atSection.style.display = '';
  } else {
    itemDiv.style.display = 'none';
    globalHid.setAttribute('name', 'scope');
    document.getElementById('udxScopeInputs').innerHTML = '';  // don't submit item scopes when global
    if (atSection) atSection.style.display = 'none';
    // Reset to STANDING when switching to global
    document.querySelectorAll('input[name="accessType"]').forEach(function(r) { r.checked = r.value === 'STANDING'; });
    udxAccessTypeChange('STANDING');
  }
  udxUpdateSummary();
}

// --- Scope picker modal ---
var udxSelected = [];           // [{path, type}, ...] current multi-selection (add mode)
var udxScopeSuggestBase = '';   // set from #udxBootstrap in init()
var udxArrowIdx    = -1;
var udxSearchTimer = null;
var udxFetchSeq    = 0;
var udxScopeXhr    = null;
// House-style inline SVG icons for the scope picker (replace emoji; currentColor = theme-aware).
var UDX_IC_FOLDER = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>';
var UDX_IC_JOB    = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:block"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>';

function udxSelectedPaths() { return udxSelected.map(function(s){ return s.path; }); }
function udxIsSelected(path) { return udxSelectedPaths().indexOf(path) >= 0; }

function udxModalOpen() {
  udxArrowIdx = -1;
  var modal = document.getElementById('udxScopeModal');
  modal.style.opacity = '1';
  modal.style.pointerEvents = 'auto';
  var box = modal.querySelector('[data-modal-box]');
  if (box) {
    var btn = document.getElementById('udxScopeBtn');
    if (btn) {
      var r = btn.getBoundingClientRect();
      var dx = (r.left + r.width  / 2) - window.innerWidth  / 2;
      var dy = (r.top  + r.height / 2) - window.innerHeight / 2;
      box.style.setProperty('--genie-dx', dx.toFixed(1) + 'px');
      box.style.setProperty('--genie-dy', dy.toFixed(1) + 'px');
    }
    box.style.animation = 'none'; box.offsetHeight; box.style.animation = 'udxModalIn 0.45s cubic-bezier(0.34,1.56,0.64,1)';
  }
  var search = document.getElementById('udxModalSearch');
  search.value = '';
  udxModalFilter('');
  udxModalFooter();
  setTimeout(function(){ search.focus(); }, 60);
  document.addEventListener('keydown', udxModalKey);
}

function udxModalClose() {
  var modal = document.getElementById('udxScopeModal');
  var box   = modal.querySelector('[data-modal-box]');
  document.removeEventListener('keydown', udxModalKey);
  udxArrowIdx = -1;
  modal.style.pointerEvents = 'none';
  if (box) {
    var btn = document.getElementById('udxScopeBtn');
    if (btn) {
      var r = btn.getBoundingClientRect();
      var dx = (r.left + r.width  / 2) - window.innerWidth  / 2;
      var dy = (r.top  + r.height / 2) - window.innerHeight / 2;
      box.style.setProperty('--genie-dx', dx.toFixed(1) + 'px');
      box.style.setProperty('--genie-dy', dy.toFixed(1) + 'px');
    }
    box.style.animation = 'udxModalOut 0.28s ease-in forwards';
    setTimeout(function() { modal.style.opacity = '0'; }, 240);
  } else {
    modal.style.opacity = '0';
  }
}

function udxModalConfirm() {
  if (!udxSelected.length) return;
  udxApplyScopeInputs();
  udxModalClose();
  udxUpdateSummary();
}

// Rebuild the hidden "scope" inputs (one per selected item) and the picker button label.
function udxApplyScopeInputs() {
  var cont = document.getElementById('udxScopeInputs');
  cont.innerHTML = '';
  udxSelected.forEach(function(s) {
    var inp = document.createElement('input');
    inp.type = 'hidden'; inp.name = 'scope'; inp.value = s.path;
    cont.appendChild(inp);
  });
  var lbl  = document.getElementById('udxScopeLbl');
  var icon = document.getElementById('udxScopeIcon');
  var clr  = document.getElementById('udxScopeClear');
  if (udxSelected.length === 1) {
    lbl.textContent = udxSelected[0].path; lbl.style.color = 'inherit';
    icon.innerHTML = udxSelected[0].type === 'folder' ? UDX_IC_FOLDER : UDX_IC_JOB;
    clr.style.display = 'inline-flex';
  } else if (udxSelected.length > 1) {
    lbl.textContent = udxSelected.length + ' items selected'; lbl.style.color = 'inherit';
    icon.innerHTML = UDX_IC_FOLDER;
    clr.style.display = 'inline-flex';
  } else {
    lbl.textContent = 'Select jobs or folders…'; lbl.style.color = '';
    icon.innerHTML = UDX_IC_FOLDER;
    clr.style.display = 'none';
  }
  // Keep the (nameless, add-mode) holder in sync for the summary line.
  document.getElementById('udxScopeValue').value = udxSelectedPaths().join(',');
}

function udxScopeClearFn() {
  udxSelected = [];
  udxApplyScopeInputs();
  udxUpdateSummary();
}

function udxModalKey(e) {
  if (e.key === 'Escape') { udxModalClose(); return; }
  var rows = Array.prototype.slice.call(document.querySelectorAll('.udx-mrow'));
  if (!rows.length) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    udxArrowIdx = Math.min(udxArrowIdx + 1, rows.length - 1);
    udxArrowFocus(rows);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    udxArrowIdx = Math.max(udxArrowIdx - 1, 0);
    udxArrowFocus(rows);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (udxArrowIdx >= 0 && rows[udxArrowIdx]) {
      rows[udxArrowIdx].click();
    } else if (udxSelected.length) {
      udxModalConfirm();
    }
  }
}

function udxArrowFocus(rows) {
  rows.forEach(function(r, i) {
    r.style.outline = (i === udxArrowIdx) ? '2px solid var(--blue)' : 'none';
  });
  if (rows[udxArrowIdx]) rows[udxArrowIdx].scrollIntoView({ block: 'nearest' });
}

// Toggle an item in/out of the selection and restyle its row + footer.
function udxModalToggle(item, row) {
  var i = udxSelectedPaths().indexOf(item.path);
  if (i >= 0) udxSelected.splice(i, 1);
  else udxSelected.push({ path: item.path, type: item.type });
  udxStyleRow(row, udxIsSelected(item.path));
  udxModalFooter();
}

function udxStyleRow(row, sel) {
  row.style.background = sel ? 'var(--rg-info-bg)' : '';
  row.style.borderLeftColor = sel ? 'var(--blue)' : 'transparent';
  var chk = row.querySelector('.udx-mcheck');
  if (chk) {
    chk.className = 'udx-mcheck' + (sel ? ' udx-mcheck--on' : '');
    chk.innerHTML = sel
      ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
      : '';
  }
}

function udxModalFooter() {
  var lbl = document.getElementById('udxModalLbl');
  var btn = document.getElementById('udxModalOk');
  var n = udxSelected.length;
  if (n === 0) {
    lbl.textContent = 'Nothing selected'; lbl.style.color = '#aaa';
    btn.setAttribute('disabled', 'disabled');
  } else {
    lbl.textContent = (n === 1) ? udxSelected[0].path : (n + ' items selected');
    lbl.style.color = 'var(--text-color)';
    btn.removeAttribute('disabled');
  }
}

// Debounced, server-side search. Fetches matches fresh on every keystroke so large
// instances aren't serialised into the page and newly-created items are findable.
function udxModalFilter(q) {
  if (udxSearchTimer) clearTimeout(udxSearchTimer);
  udxArrowIdx = -1;
  var seq = ++udxFetchSeq;
  udxSearchTimer = setTimeout(function() {
    if (udxScopeXhr) udxScopeXhr.abort();
    udxScopeXhr = new XMLHttpRequest();
    udxScopeXhr.open('GET', udxScopeSuggestBase + '?q=' + encodeURIComponent(q), true);
    udxScopeXhr.onload = function() {
      if (seq !== udxFetchSeq) return;  // a newer query already fired
      var items = [];
      if (udxScopeXhr.status === 200) {
        try { items = JSON.parse(udxScopeXhr.responseText) || []; } catch (e) { items = []; }
      }
      udxModalRenderResults(items, q);
    };
    udxScopeXhr.onerror = function() {
      if (seq !== udxFetchSeq) return;
      document.getElementById('udxModalBody').innerHTML =
        '<div style="padding:40px;text-align:center;color:#ccc;font-size:0.9em;">Could not load jobs and folders</div>';
    };
    udxScopeXhr.send();
  }, 160);
}

function udxModalRenderResults(items, q) {
  var body = document.getElementById('udxModalBody');
  body.innerHTML = '';
  var lq = q.toLowerCase();

  var countBar = document.createElement('div');
  countBar.style.cssText = 'padding:8px 24px 4px;font-size:0.75em;color:#bbb;font-weight:600;letter-spacing:0.05em;text-transform:uppercase;';
  countBar.textContent = items.length + (items.length === 1 ? ' result' : ' results')
    + (items.length >= 50 ? ' - refine to see more' : '');
  body.appendChild(countBar);

  if (!items.length) {
    var none = document.createElement('div');
    none.style.cssText = 'padding:40px;text-align:center;color:#ccc;font-size:0.9em;';
    none.textContent = q ? 'No matching jobs or folders' : 'No jobs or folders yet';
    body.appendChild(none);
    return;
  }
  items.forEach(function(item) { body.appendChild(udxBuildResultRow(item, q, lq)); });
}

function udxBuildResultRow(item, q, lq) {
  var path = item.path;
  var isFolder = item.type === 'folder';
  var parts = path.split('/');
  var name = parts[parts.length - 1];
  var parent = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
  var sel = udxIsSelected(path);

  var row = document.createElement('div');
  row.className = 'udx-mrow';
  row.setAttribute('data-path', path);
  row.style.cssText = 'display:flex;align-items:center;gap:12px;padding:10px 24px;cursor:pointer;'
    + 'border-left:4px solid transparent;transition:background 0.12s;'
    + (sel ? 'background:var(--rg-info-bg);border-left-color:var(--blue);' : '');
  row.onmouseenter = function(){ if(!udxIsSelected(path)) this.style.background='var(--rg-neutral-bg)'; };
  row.onmouseleave = function(){ if(!udxIsSelected(path)) this.style.background=''; };

  var chk = document.createElement('span');
  chk.className = 'udx-mcheck' + (sel ? ' udx-mcheck--on' : '');
  if (sel) chk.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

  var iconEl = document.createElement('span');
  iconEl.style.cssText = 'flex-shrink:0;display:inline-flex;';
  iconEl.innerHTML = isFolder
    ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--warning-color)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/></svg>'
    : '<svg width="18" height="18" viewBox="0 0 24 24" fill="var(--blue)" stroke="none"><polygon points="6,3 20,12 6,21"/></svg>';

  var textEl = document.createElement('div');
  textEl.style.cssText = 'display:flex;flex-direction:column;gap:2px;min-width:0;';
  var nameEl = document.createElement('div');
  nameEl.style.cssText = 'font-size:0.93em;font-weight:500;color:var(--text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
  var lo = lq ? name.toLowerCase().indexOf(lq) : -1;
  if (lo >= 0) {
    nameEl.appendChild(document.createTextNode(name.substring(0, lo)));
    var mk = document.createElement('mark');
    mk.style.cssText = 'background:rgba(26,115,232,0.15);color:var(--rg-info-fg);border-radius:2px;padding:0 2px;';
    mk.textContent = name.substring(lo, lo + q.length);
    nameEl.appendChild(mk);
    nameEl.appendChild(document.createTextNode(name.substring(lo + q.length)));
  } else {
    nameEl.textContent = name;
  }
  textEl.appendChild(nameEl);
  if (parent) {
    var parentEl = document.createElement('div');
    parentEl.style.cssText = 'font-size:0.78em;color:#bbb;font-family:monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
    parentEl.textContent = parent;
    textEl.appendChild(parentEl);
  }

  row.appendChild(chk);
  row.appendChild(iconEl);
  row.appendChild(textEl);
  row.onclick = function(){ udxModalToggle(item, row); };
  return row;
}

// ── Init (server values + load-time DOM wiring) ─────────────────────
function udxInit() {
  // Server values relocated out of this .js into #udxBootstrap data-* attributes.
  var boot = document.getElementById('udxBootstrap');
  if (boot) {
    udxUserIsGlobalAdmin = boot.getAttribute('data-global-admin') === 'true';
    udxSuggestBase = boot.getAttribute('data-suggest-base') || '';
    udxScopeSuggestBase = boot.getAttribute('data-scope-suggest-base') || '';
  }

  // Build permission metadata from the rendered picker (escaping-safe).
  document.querySelectorAll('#udxCustomPerms .udx-perm-cb').forEach(function(cb) {
    udxPermMeta[cb.value] = {
      name:  cb.getAttribute('data-name')  || cb.value,
      group: cb.getAttribute('data-group') || 'Other',
      short: cb.getAttribute('data-short') || cb.value
    };
    cb.addEventListener('change', udxPermChanged);
  });

  // Block a scoped grant for a user who already has global Admin (add only).
  var form = document.querySelector('form[name="udxGrantForm"]');
  if (form) {
    form.addEventListener('submit', function(e) {
      if (udxConflictConfirmed || udxIsEdit) return;
      var scopeType = document.querySelector('input[name="scopeType"]:checked');
      if (scopeType && scopeType.value === 'item' && udxUserIsGlobalAdmin) {
        e.preventDefault();
        var sidEl = document.querySelector('form[name="udxGrantForm"] input[name="sid"]');
        document.getElementById('udxConflictSid').textContent = sidEl ? sidEl.value : '';
        document.getElementById('udxConflictModal').style.display = 'flex';
      }
    });
  }

  // Render expiry badges from ISO strings
  document.querySelectorAll('.udx-expiry-badge').forEach(function(el) {
    var iso = el.getAttribute('data-expires');
    if (!iso) return;
    var exp = new Date(iso);
    var now = new Date();
    var diffDays = Math.ceil((exp - now) / 86400000);
    var dateStr = exp.toLocaleDateString(undefined, { month:'short', day:'numeric', year:'numeric' });
    if (diffDays < 0) {
      el.textContent = 'Expired';
      el.classList.add('udx-expiry-soon');
    } else if (diffDays <= 7) {
      el.textContent = diffDays === 0 ? 'Expires today' : 'Expires in ' + diffDays + 'd';
      el.classList.add('udx-expiry-soon');
    } else {
      el.textContent = dateStr;
    }
  });

  // ── Event-handler wiring (CSP: no inline on* attributes) ────────────
  // Each listener reproduces exactly what the old inline handler did.
  function wire(id, evt, fn) {
    var el = document.getElementById(id);
    if (el) el.addEventListener(evt, fn);
  }

  // Temp-password modal
  wire('udxCopyTmpBtn', 'click', copyTmpPwd);
  wire('udxTmpPwdDone', 'click', function() {
    var ov = document.getElementById('tmpPwdOverlay');
    if (ov) ov.style.display = 'none';
  });

  // Edit-details modal: open / close (native accounts only; elements absent otherwise)
  wire('udxEditDetailsBtn', 'click', function() {
    var ov = document.getElementById('udxEditOverlay');
    if (ov) {
      ov.style.display = 'flex';
      var fn = document.getElementById('udxEditFullName');
      if (fn) fn.focus();
    }
  });
  wire('udxEditCancel', 'click', function() {
    var ov = document.getElementById('udxEditOverlay');
    if (ov) ov.style.display = 'none';
  });
  var editOv = document.getElementById('udxEditOverlay');
  if (editOv) {
    editOv.addEventListener('click', function(e) {
      if (e.target === editOv) editOv.style.display = 'none';  // click backdrop to dismiss
    });
  }

  // Reset-password: open the in-app confirm modal (no browser confirm dialog)
  wire('udxResetPwBtn', 'click', function() {
    var ov = document.getElementById('udxResetOverlay');
    if (ov) ov.style.display = 'flex';
  });
  wire('udxResetCancel', 'click', function() {
    var ov = document.getElementById('udxResetOverlay');
    if (ov) ov.style.display = 'none';
  });
  wire('udxResetConfirm', 'click', function() {
    var form = document.getElementById('udxResetPwForm');
    if (form) form.submit();
  });
  var resetOv = document.getElementById('udxResetOverlay');
  if (resetOv) {
    resetOv.addEventListener('click', function(e) {
      if (e.target === resetOv) resetOv.style.display = 'none';  // click backdrop to dismiss
    });
  }

  // Add Access buttons (header + empty state)
  document.querySelectorAll('.js-udx-add').forEach(function(btn) {
    btn.addEventListener('click', udxShowAdd);
  });

  // Edit assignment buttons (per-row; args come from data-* attributes)
  document.querySelectorAll('.js-udx-edit').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var perms = [];
      try { perms = JSON.parse(this.dataset.perms || '[]'); } catch (e) { perms = []; }
      udxShowEdit(this.dataset.scope, this.dataset.scopeDisplay, this.dataset.role, perms,
        this.dataset.expires, this.dataset.accessType, this.dataset.approverGroup,
        this.dataset.maxDuration, this.dataset.approvalTimeout);
    });
  });

  // Revoke assignment buttons (per-row; destructive) - confirmation handled by the shared in-app
  // modal (rg/rgConfirm.js) via each button's data-confirm attribute; no native confirm() here.

  // Drawer open / close
  wire('udxDrawerScrim', 'click', udxCloseDrawer);
  wire('udxDrawerClose', 'click', udxCloseDrawer);
  wire('udxDrawerCancel', 'click', udxCloseDrawer);

  // Scope-type radios (value matches the old literal arg)
  document.querySelectorAll('.js-udx-scopetype').forEach(function(r) {
    r.addEventListener('change', function() { udxScopeChange(this.value); });
  });

  // Scope picker open / clear
  wire('udxScopeBtn', 'click', udxModalOpen);
  wire('udxScopeClear', 'click', udxScopeClearFn);

  // What-to-grant mode cards
  wire('udxModeRole', 'click', function() { udxSetMode('role'); });
  wire('udxModeCustom', 'click', function() { udxSetMode('custom'); });

  // Role select
  wire('udxRoleSelect', 'change', udxRoleChange);

  // Custom permission filter
  wire('udxPermFilter', 'input', function() { udxPermFilterFn(this.value); });

  // Select-all per permission group
  document.querySelectorAll('.udx-selall').forEach(function(sa) {
    sa.addEventListener('click', function(e) { udxToggleGroup(e, this); });
  });

  // Expiry date
  wire('udxExpiresAt', 'change', function() {
    udxUpdateExpiryHint(this.value, 'udxExpiryHint');
    udxUpdateSummary();
  });

  // Access-type radios (value matches the old literal arg)
  document.querySelectorAll('.js-udx-accesstype').forEach(function(r) {
    r.addEventListener('change', function() { udxAccessTypeChange(this.value); });
  });

  // Approver chip input
  wire('udxApproverInput', 'input', function() {
    udxChipSearch(this.value, 'udxApproverDrop', 'udxApproverChips', 'udxApprovers');
  });
  wire('udxApproverInput', 'keydown', function(e) {
    udxChipKeydown(e, 'udxApproverInput', 'udxApproverDrop', 'udxApproverChips', 'udxApprovers');
  });
  wire('udxApproverInput', 'blur', function() {
    setTimeout(function() {
      var d = document.getElementById('udxApproverDrop');
      if (d) d.style.display = 'none';
    }, 200);
  });

  // JIT number inputs: a wheel scroll must not nudge the value
  wire('udxMaxDuration', 'wheel', function() { this.blur(); });
  wire('udxApprovalTimeout', 'wheel', function() { this.blur(); });

  // Global-admin conflict modal
  wire('udxConflictCancelBtn', 'click', udxConflictCancel);
  wire('udxConflictProceedBtn', 'click', udxConflictProceed);

  // Scope picker modal: backdrop click, close (with hover), search, cancel, confirm
  wire('udxScopeModal', 'click', function(e) { if (e.target === this) udxModalClose(); });
  wire('udxScopeModalClose', 'click', udxModalClose);
  var scopeModalCloseBtn = document.getElementById('udxScopeModalClose');
  if (scopeModalCloseBtn) {
    scopeModalCloseBtn.addEventListener('mouseenter', function() {
      this.style.background = 'var(--rg-card-border)'; this.style.color = '#333';
    });
    scopeModalCloseBtn.addEventListener('mouseleave', function() {
      this.style.background = 'none'; this.style.color = '#bbb';
    });
  }
  wire('udxModalSearch', 'input', function() { udxModalFilter(this.value); });
  var modalSearch = document.getElementById('udxModalSearch');
  if (modalSearch) {
    modalSearch.addEventListener('focus', function() {
      this.style.borderColor = 'var(--blue)';
      this.style.boxShadow = '0 0 0 3px rgba(26,115,232,0.12)';
      this.style.background = '#fff';
    });
    modalSearch.addEventListener('blur', function() {
      this.style.borderColor = 'var(--rg-card-border)';
      this.style.boxShadow = 'none';
      this.style.background = 'var(--rg-neutral-bg)';
    });
  }
  wire('udxModalCancel', 'click', udxModalClose);
  wire('udxModalOk', 'click', udxModalConfirm);
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', udxInit);
} else {
  udxInit();
}
