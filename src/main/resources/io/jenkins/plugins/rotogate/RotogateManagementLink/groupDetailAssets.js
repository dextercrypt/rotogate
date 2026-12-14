/*
 * Group-detail page behaviour: add/edit access panels, expiry hints, and the
 * scope-picker modal (server-side search + multi-select).
 * Loaded as a Jenkins adjunct: <st:adjunct includes="io.jenkins.plugins.rotogate.RotogateManagementLink.groupDetailAssets"/>
 * Externalised from groupDetail.jelly's inline <script> for CSP compliance (Jenkins hosting).
 * The picker searches jobs/folders server-side via the suggestScopeItems endpoint; its
 * base URL is read from #udxScopeBoot's data-* attribute, since a static adjunct is cached
 * and cannot contain Jelly EL expressions.
 * Functions stay global because the jelly's onclick handlers call them.
 */
function udxShowAdd() {
  document.getElementById('udxEditPanel').style.display = 'none';
  document.getElementById('udxAddPanel').style.display = '';
  document.getElementById('udxAddPanel').scrollIntoView({ behavior:'smooth', block:'nearest' });
  var sel = document.getElementById('udxRoleSelect');
  if (sel) udxRoleChange(sel.value);
}
function udxHideAdd() { document.getElementById('udxAddPanel').style.display = 'none'; }
function udxShowEdit(scope, scopeDisplay, roleId, customPermsArr, expiresAt) {
  document.getElementById('udxAddPanel').style.display = 'none';
  document.getElementById('udxEditScope').value = scope;
  document.getElementById('udxEditScopeDisplay').textContent = scopeDisplay || scope;
  var sel = document.getElementById('udxEditRoleSelect');
  for (var i = 0; i < sel.options.length; i++) {
    if (sel.options[i].value === roleId) { sel.selectedIndex = i; break; }
  }
  udxEditRoleChange(roleId);
  document.querySelectorAll('.udx-edit-perm-cb').forEach(function(cb) {
    cb.checked = Array.isArray(customPermsArr) && customPermsArr.indexOf(cb.value) >= 0;
  });
  var dateInput = document.getElementById('udxEditExpiresAt');
  dateInput.value = expiresAt ? expiresAt.substring(0,10) : '';
  udxUpdateExpiryHint(dateInput.value, 'udxEditExpiryHint');
  document.getElementById('udxEditPanel').style.display = '';
  document.getElementById('udxEditPanel').scrollIntoView({ behavior:'smooth', block:'nearest' });
}
function udxHideEdit() { document.getElementById('udxEditPanel').style.display = 'none'; }
function udxEditRoleChange(val) {
  var p = document.getElementById('udxEditCustomPerms');
  p.style.display = val === 'CUSTOM' ? '' : 'none';
  if (val !== 'CUSTOM') document.querySelectorAll('.udx-edit-perm-cb').forEach(function(cb){ cb.checked=false; });
}
function udxRoleChange(val) {
  var p = document.getElementById('udxCustomPerms');
  p.style.display = val === 'CUSTOM' ? '' : 'none';
  if (val !== 'CUSTOM') p.querySelectorAll('input[type=checkbox]').forEach(function(cb){ cb.checked=false; });
}
function udxUpdateExpiryHint(val, hintId) {
  var hint = document.getElementById(hintId); if (!hint) return;
  if (!val) { hint.textContent='Access will be automatically revoked at end of this day.'; hint.style.color='#999'; return; }
  var d = new Date(val+'T00:00:00');
  hint.textContent='Access will be revoked after '+d.toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric'})+'.';
  hint.style.color='var(--warning-color)';
}
function udxScopeChange(val) {
  var itemDiv=document.getElementById('udxItemInput');
  var scopeVal=document.getElementById('udxScopeValue');
  var globalHid=document.getElementById('udxScopeGlobal');
  scopeVal.removeAttribute('name');  // add mode submits via the injected #udxScopeInputs
  if (val==='item') {
    itemDiv.style.display='';
    globalHid.removeAttribute('name');
    udxApplyScopeInputs();           // (re)build hidden scope inputs from the current selection
  } else {
    itemDiv.style.display='none';
    globalHid.setAttribute('name','scope');
    document.getElementById('udxScopeInputs').innerHTML='';  // don't submit item scopes when global
  }
}

// --- Scope picker modal (server-side search + multi-select) ---
var udxSelected = [];           // [{path, type}, ...] current multi-selection
var udxScopeSuggestBase = '';   // set from #udxScopeBoot in init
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
  var modal=document.getElementById('udxScopeModal'); modal.style.opacity='1'; modal.style.pointerEvents='auto';
  var box=modal.querySelector('[data-modal-box]');
  if(box){ var btn=document.getElementById('udxScopeBtn'); if(btn){var r=btn.getBoundingClientRect();box.style.setProperty('--genie-dx',(r.left+r.width/2-window.innerWidth/2).toFixed(1)+'px');box.style.setProperty('--genie-dy',(r.top+r.height/2-window.innerHeight/2).toFixed(1)+'px');} box.style.animation='none';box.offsetHeight;box.style.animation='udxModalIn 0.45s cubic-bezier(0.34,1.56,0.64,1)'; }
  var search=document.getElementById('udxModalSearch'); search.value=''; udxModalFilter(''); udxModalFooter();
  setTimeout(function(){search.focus();},60); document.addEventListener('keydown',udxModalKey);
}
function udxModalClose() {
  var modal=document.getElementById('udxScopeModal'); var box=modal.querySelector('[data-modal-box]');
  document.removeEventListener('keydown',udxModalKey); udxArrowIdx=-1; modal.style.pointerEvents='none';
  if(box){var btn=document.getElementById('udxScopeBtn');if(btn){var r=btn.getBoundingClientRect();box.style.setProperty('--genie-dx',(r.left+r.width/2-window.innerWidth/2).toFixed(1)+'px');box.style.setProperty('--genie-dy',(r.top+r.height/2-window.innerHeight/2).toFixed(1)+'px');}box.style.animation='udxModalOut 0.28s ease-in forwards';setTimeout(function(){modal.style.opacity='0';},240);}else{modal.style.opacity='0';}
}
function udxModalConfirm() {
  if(!udxSelected.length) return;
  udxApplyScopeInputs();
  udxModalClose();
}

// Rebuild the hidden "scope" inputs (one per selected item) and the picker button label.
function udxApplyScopeInputs() {
  var cont=document.getElementById('udxScopeInputs');
  cont.innerHTML='';
  udxSelected.forEach(function(s){
    var inp=document.createElement('input');
    inp.type='hidden'; inp.name='scope'; inp.value=s.path;
    cont.appendChild(inp);
  });
  var lbl=document.getElementById('udxScopeLbl');
  var icon=document.getElementById('udxScopeIcon');
  var clr=document.getElementById('udxScopeClear');
  if(udxSelected.length===1){
    lbl.textContent=udxSelected[0].path; lbl.style.color='inherit';
    icon.innerHTML=udxSelected[0].type==='folder'?UDX_IC_FOLDER:UDX_IC_JOB;
    clr.style.display='inline-flex';
  }else if(udxSelected.length>1){
    lbl.textContent=udxSelected.length+' items selected'; lbl.style.color='inherit';
    icon.innerHTML=UDX_IC_FOLDER;
    clr.style.display='inline-flex';
  }else{
    lbl.textContent='Select jobs or folders…'; lbl.style.color='#aaa';
    icon.innerHTML=UDX_IC_FOLDER;
    clr.style.display='none';
  }
  document.getElementById('udxScopeValue').value=udxSelectedPaths().join(',');
}
function udxScopeClearFn() {
  udxSelected=[];
  udxApplyScopeInputs();
}
function udxModalKey(e) {
  if(e.key==='Escape'){udxModalClose();return;}
  var rows=Array.prototype.slice.call(document.querySelectorAll('.udx-mrow')); if(!rows.length) return;
  if(e.key==='ArrowDown'){e.preventDefault();udxArrowIdx=Math.min(udxArrowIdx+1,rows.length-1);udxArrowFocus(rows);}
  else if(e.key==='ArrowUp'){e.preventDefault();udxArrowIdx=Math.max(udxArrowIdx-1,0);udxArrowFocus(rows);}
  else if(e.key==='Enter'){e.preventDefault();if(udxArrowIdx>=0&&rows[udxArrowIdx])rows[udxArrowIdx].click();else if(udxSelected.length)udxModalConfirm();}
}
function udxArrowFocus(rows){ rows.forEach(function(r,i){r.style.outline=(i===udxArrowIdx)?'2px solid var(--blue)':'none';}); if(rows[udxArrowIdx])rows[udxArrowIdx].scrollIntoView({block:'nearest'}); }

// Toggle an item in/out of the selection and restyle its row + footer.
function udxModalToggle(item,row){
  var i=udxSelectedPaths().indexOf(item.path);
  if(i>=0) udxSelected.splice(i,1);
  else udxSelected.push({path:item.path,type:item.type});
  udxStyleRow(row,udxIsSelected(item.path));
  udxModalFooter();
}
function udxStyleRow(row,sel){
  row.style.background=sel?'var(--rg-info-bg)':'';
  row.style.borderLeftColor=sel?'var(--blue)':'transparent';
  var chk=row.querySelector('.udx-mcheck');
  if(chk){
    chk.className='udx-mcheck'+(sel?' udx-mcheck--on':'');
    chk.innerHTML=sel?'<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>':'';
  }
}
function udxModalFooter(){
  var lbl=document.getElementById('udxModalLbl');var btn=document.getElementById('udxModalOk');
  var n=udxSelected.length;
  if(n===0){lbl.textContent='Nothing selected';lbl.style.color='#aaa';btn.setAttribute('disabled','disabled');}
  else{lbl.textContent=(n===1)?udxSelected[0].path:(n+' items selected');lbl.style.color='var(--text-color)';btn.removeAttribute('disabled');}
}
// Debounced, server-side search. Fetches matches fresh on every keystroke so large
// instances aren't serialised into the page and newly-created items are findable.
function udxModalFilter(q) {
  if(udxSearchTimer) clearTimeout(udxSearchTimer);
  udxArrowIdx=-1;
  var seq=++udxFetchSeq;
  udxSearchTimer=setTimeout(function(){
    if(udxScopeXhr) udxScopeXhr.abort();
    udxScopeXhr=new XMLHttpRequest();
    udxScopeXhr.open('GET',udxScopeSuggestBase+'?q='+encodeURIComponent(q),true);
    udxScopeXhr.onload=function(){
      if(seq!==udxFetchSeq) return;  // a newer query already fired
      var items=[];
      if(udxScopeXhr.status===200){ try{ items=JSON.parse(udxScopeXhr.responseText)||[]; }catch(e){ items=[]; } }
      udxModalRenderResults(items,q);
    };
    udxScopeXhr.onerror=function(){
      if(seq!==udxFetchSeq) return;
      document.getElementById('udxModalBody').innerHTML='<div style="padding:40px;text-align:center;color:#ccc;font-size:0.9em;">Could not load jobs and folders</div>';
    };
    udxScopeXhr.send();
  },160);
}
function udxModalRenderResults(items,q){
  var body=document.getElementById('udxModalBody');body.innerHTML='';
  var lq=q.toLowerCase();
  var countBar=document.createElement('div');
  countBar.style.cssText='padding:8px 24px 4px;font-size:0.75em;color:#bbb;font-weight:600;letter-spacing:0.05em;text-transform:uppercase;';
  countBar.textContent=items.length+(items.length===1?' result':' results')+(items.length>=50?' - refine to see more':'');
  body.appendChild(countBar);
  if(!items.length){
    var none=document.createElement('div');
    none.style.cssText='padding:40px;text-align:center;color:#ccc;font-size:0.9em;';
    none.textContent=q?'No matching jobs or folders':'No jobs or folders yet';
    body.appendChild(none); return;
  }
  items.forEach(function(item){ body.appendChild(udxBuildResultRow(item,q,lq)); });
}
function udxBuildResultRow(item,q,lq){
  var path=item.path;var isFolder=item.type==='folder';
  var parts=path.split('/');var name=parts[parts.length-1];var parent=parts.length>1?parts.slice(0,-1).join('/'):'';
  var sel=udxIsSelected(path);
  var row=document.createElement('div');row.className='udx-mrow';row.setAttribute('data-path',path);
  row.style.cssText='display:flex;align-items:center;gap:12px;padding:10px 24px;cursor:pointer;border-left:4px solid transparent;transition:background 0.12s;'+(sel?'background:var(--rg-info-bg);border-left-color:var(--blue);':'');
  row.onmouseenter=function(){if(!udxIsSelected(path))this.style.background='var(--rg-neutral-bg)';};
  row.onmouseleave=function(){if(!udxIsSelected(path))this.style.background='';};
  var chk=document.createElement('span');
  chk.className='udx-mcheck'+(sel?' udx-mcheck--on':'');
  if(sel)chk.innerHTML='<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
  var iconEl=document.createElement('span');iconEl.style.cssText='flex-shrink:0;display:inline-flex;';
  iconEl.innerHTML=isFolder?'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--warning-color)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/></svg>':'<svg width="18" height="18" viewBox="0 0 24 24" fill="var(--blue)" stroke="none"><polygon points="6,3 20,12 6,21"/></svg>';
  var textEl=document.createElement('div');textEl.style.cssText='display:flex;flex-direction:column;gap:2px;min-width:0;';
  var nameEl=document.createElement('div');nameEl.style.cssText='font-size:0.93em;font-weight:500;color:var(--text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
  var lo=lq?name.toLowerCase().indexOf(lq):-1;
  if(lo>=0){
    nameEl.appendChild(document.createTextNode(name.substring(0,lo)));
    var mk=document.createElement('mark');mk.style.cssText='background:rgba(26,115,232,0.15);color:var(--rg-info-fg);border-radius:2px;padding:0 2px;';
    mk.textContent=name.substring(lo,lo+q.length);
    nameEl.appendChild(mk);
    nameEl.appendChild(document.createTextNode(name.substring(lo+q.length)));
  }else{ nameEl.textContent=name; }
  textEl.appendChild(nameEl);
  if(parent){var pe=document.createElement('div');pe.style.cssText='font-size:0.78em;color:#bbb;font-family:monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';pe.textContent=parent;textEl.appendChild(pe);}
  row.appendChild(chk);row.appendChild(iconEl);row.appendChild(textEl);
  row.onclick=function(){udxModalToggle(item,row);};
  return row;
}

// Wire all former inline on* handlers (CSP compliance). Runs once at DOM ready.
function udxWireGroupDetail() {
  // + Add Access buttons (section header + empty-state)
  document.querySelectorAll('.js-udx-add').forEach(function(el) {
    el.addEventListener('click', function() { udxShowAdd(); });
  });
  // Remove-group form confirmation is handled by the shared in-app modal (rg/rgConfirm.js) via the
  // form's data-confirm attribute; no native confirm() here.
  // Per-row Edit buttons
  document.querySelectorAll('.js-udx-edit').forEach(function(el) {
    el.addEventListener('click', function() {
      var perms = [];
      try { perms = JSON.parse(this.dataset.perms); } catch (err) { perms = []; }
      udxShowEdit(this.dataset.scope, this.dataset.scopeDisplay, this.dataset.role, perms, this.dataset.expires);
    });
  });
  // Per-row Revoke buttons - confirmation handled by the shared in-app modal (rg/rgConfirm.js)
  // via each button's data-confirm attribute; no native confirm() here.
  // Scope-type radios
  document.querySelectorAll('.js-udx-scope-radio').forEach(function(el) {
    el.addEventListener('change', function() { udxScopeChange(this.value); });
  });
  var scopeBtn = document.getElementById('udxScopeBtn');
  if (scopeBtn) {
    scopeBtn.addEventListener('click', function() { udxModalOpen(); });
    scopeBtn.addEventListener('mouseenter', function() {
      this.style.borderColor = 'var(--blue)';
      this.style.boxShadow = '0 0 0 3px rgba(26,115,232,0.12)';
    });
    scopeBtn.addEventListener('mouseleave', function() {
      this.style.borderColor = 'var(--input-border,var(--rg-card-border))';
      this.style.boxShadow = 'none';
    });
  }
  var scopeClear = document.getElementById('udxScopeClear');
  if (scopeClear) scopeClear.addEventListener('click', function() { udxScopeClearFn(); });
  var roleSelect = document.getElementById('udxRoleSelect');
  if (roleSelect) roleSelect.addEventListener('change', function() { udxRoleChange(this.value); });
  var expiresAt = document.getElementById('udxExpiresAt');
  if (expiresAt) expiresAt.addEventListener('change', function() { udxUpdateExpiryHint(this.value, 'udxExpiryHint'); });
  var addCancel = document.getElementById('udxAddCancel');
  if (addCancel) addCancel.addEventListener('click', function() { udxHideAdd(); });
  var editRoleSelect = document.getElementById('udxEditRoleSelect');
  if (editRoleSelect) editRoleSelect.addEventListener('change', function() { udxEditRoleChange(this.value); });
  var editExpiresAt = document.getElementById('udxEditExpiresAt');
  if (editExpiresAt) editExpiresAt.addEventListener('change', function() { udxUpdateExpiryHint(this.value, 'udxEditExpiryHint'); });
  var editCancel = document.getElementById('udxEditCancel');
  if (editCancel) editCancel.addEventListener('click', function() { udxHideEdit(); });
  var modal = document.getElementById('udxScopeModal');
  if (modal) modal.addEventListener('click', function(e) { if (e.target === this) udxModalClose(); });
  var modalCloseX = document.getElementById('udxModalCloseX');
  if (modalCloseX) modalCloseX.addEventListener('click', function() { udxModalClose(); });
  var modalSearch = document.getElementById('udxModalSearch');
  if (modalSearch) modalSearch.addEventListener('input', function() { udxModalFilter(this.value); });
  var modalCancel = document.getElementById('udxModalCancel');
  if (modalCancel) modalCancel.addEventListener('click', function() { udxModalClose(); });
  var modalOk = document.getElementById('udxModalOk');
  if (modalOk) modalOk.addEventListener('click', function() { udxModalConfirm(); });
}

function udxInitGroupDetail() {
  // The picker searches server-side; the endpoint base lives on #udxScopeBoot
  // (no EL in this cached adjunct, so it's read from a data-* attribute).
  var boot = document.getElementById('udxScopeBoot');
  if (boot) udxScopeSuggestBase = boot.getAttribute('data-scope-suggest-base') || '';

  udxWireGroupDetail();

  document.querySelectorAll('.udx-expiry-badge').forEach(function(el) {
    var iso=el.getAttribute('data-expires'); if(!iso) return;
    var exp=new Date(iso); var now=new Date(); var diffDays=Math.ceil((exp-now)/86400000);
    var dateStr=exp.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
    if(diffDays<0){el.textContent='Expired';el.classList.add('udx-expiry-soon');}
    else if(diffDays<=7){el.textContent=diffDays===0?'Expires today':'Expires in '+diffDays+'d';el.classList.add('udx-expiry-soon');}
    else{el.textContent=dateStr;}
  });
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', udxInitGroupDetail);
} else {
  udxInitGroupDetail();
}
