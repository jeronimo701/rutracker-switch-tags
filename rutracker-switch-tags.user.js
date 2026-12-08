// ==UserScript==
// @name         RuTracker — метки Switch
// @namespace    local.rutracker.switch.tags
// @version      1.0.2
// @author       jeronimo701
// @homepageURL  https://github.com/jeronimo701/rutracker-switch-tags
// @supportURL   https://github.com/jeronimo701/rutracker-switch-tags/issues
// @updateURL    https://raw.githubusercontent.com/jeronimo701/rutracker-switch-tags/main/rutracker-switch-tags.user.js
// @downloadURL  https://raw.githubusercontent.com/jeronimo701/rutracker-switch-tags/main/rutracker-switch-tags.user.js
// @description  Цветные метки и скрытие тем по своим правилам, без сетевых запросов.
// @match        https://rutracker.org/forum/viewforum.php*
// @match        https://rutracker.org/forum/tracker.php*
// @match        https://www.rutracker.org/forum/viewforum.php*
// @match        https://www.rutracker.org/forum/tracker.php*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// @noframes
// ==/UserScript==
(() => {
  'use strict';
  const KEY = 'rules-v1';
  const text = s => String(s ?? '').normalize('NFKC').replaceAll('ё', 'е').replaceAll('Ё', 'Е');
  const bracket = s => [...s.matchAll(/\[([^\[\]]+)\]/g)].map(m => m[1]);
  const rusMod = /(?:^|[^\p{L}\p{N}])(?:rus\s*(?:[-.: ]\s*)?\(?\s*mod\b|рус\s*(?:[-.: ]\s*)?\(?\s*мод(?:[^\p{L}]|$)|русификатор(?:[^\p{L}]|$))/iu;
  const literal = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function tokens(query) {
    return text(query).split(/[\n,|]+/).map(x => x.trim().replace(/^\[([^\[\]]+)\]$/, '$1').trim()).filter(Boolean).slice(0, 60)
      .map(x => new RegExp('(?:^|[^\\p{L}\\p{N}])' + literal(x).replace(/\s+/g,'\\s+') + '(?=$|[^\\p{L}\\p{N}])','iu'));
  }
  const tests = {
    sw2: s => /\[\s*n[sz][wv]\s*2\s*\]/i.test(s) || /(?:^|[^\p{L}\p{N}])(?:nintendo\s+switch\s*2|n[sz][wv]\s*2)(?=$|[^\p{L}\p{N}])/iu.test(s),
    rusmod: s => rusMod.test(s),
    rus: s => !rusMod.test(s) && bracket(s).some(x => /(?:^|[/+ ,])(?:rus|рус)(?=$|[/+ ,])/iu.test(x)),
    eng: s => bracket(s).some(x => /(?:^|[/+ ,])eng(?=$|[/+ ,])/i.test(x)),
    brew: s => /(?:^|[^\p{L}\p{N}])(?:home[ -]?brew|хоум[ -]?брю|хум[ -]?брю)(?=$|[^\p{L}\p{N}])/iu.test(s),
    port: s => /(?:^|[^\p{L}\p{N}])(?:port|порт|порты)(?=$|[^\p{L}\p{N}])/iu.test(s),
  };
  const presets = [
    ['sw2','Switch 2','#be5260','hide','NSW2, NSV2, Nintendo Switch 2'],
    ['rusmod','RUS · мод','#337dcc','mark','RUS (Mod.), RUS MOD, русификатор'],
    ['rus','RUS','#9155d4','mark','[RUS], [RUS/Multi…]'],
    ['eng','ENG','#69758c','mark','[ENG]'],
    ['brew','Хоумбрю','#258674','mark','homebrew, хоумбрю'],
    ['port','Порт','#b76a22','mark','порт, port'],
  ].map(([kind,label,color,mode,query]) => ({id:kind, kind,label,color,mode,query,scope:'1605'}));
  const colorOK = v => /^#[0-9a-f]{6}$/i.test(v);
  function clean(r) {
    if (!r || typeof r !== 'object') return null;
    const preset = presets.find(p => p.kind === r.kind);
    const kind = preset?.kind ?? 'custom';
    const id = String(r.id ?? '').slice(0,80);
    const label = String(r.label ?? '').trim().slice(0,48);
    const query = String(preset?.query ?? r.query ?? '').trim().slice(0,600);
    const scope = String(r.scope ?? '');
    if (!id || !label || !query || !['mark','hide','off'].includes(r.mode) || !/^(?:all|\d+)$/.test(scope)) return null;
    return {id,kind,label,query,scope,color:colorOK(r.color) ? r.color : '#9155d4',mode:r.mode};
  }
  const saved = GM_getValue(KEY,null);
  let rules = (Array.isArray(saved) ? saved : presets).map(clean).filter(Boolean).slice(0,100);
  let compiled = [];
  let activeSection, revealing = false, previousHref = '';
  let host, shadow, toggle, panel, list, status, reveal, filter, search, editor, form, error, scopeInput, presetInfo;
  let editId = '', rows = new Map(), frame = 0;
  let confirmDialog, confirmTitle, confirmText, confirmAction, confirmCancel, confirmError, decision;
  let nVisible = 0, nHidden = 0;
  const sectionName = s => s === 'all' ? 'Весь сайт' : s === '1605' ? 'Switch · №1605' : 'Раздел №' + s;
  function section() {
    const p = new URLSearchParams(location.search);
    const data = [...p.getAll('f'), ...p.getAll('f[]')].flatMap(x => x.split(',')).filter(x => /^\d+$/.test(x));
    const unique = [...new Set(data)];
    return unique.length === 1 ? unique[0] : null;
  }
  function compile() {
    compiled = rules.filter(r => r.mode !== 'off' && (r.scope === 'all' || r.scope === activeSection)).map(r => {
      const match = r.kind === 'custom' ? tokens(r.query) : null;
      return { ...r, check: match ? s => match.some(re => re.test(s)) : tests[r.kind] };
    });
  }
  function el(tag, attrs, value) {
    const n = document.createElement(tag);
    if (attrs) Object.assign(n,attrs);
    if (value != null) n.textContent = value;
    return n;
  }
  const button = (label, cls, click) => {
    const n = el('button',{type:'button',className:cls || ''},label);
    n.addEventListener('click',click); return n;
  };
  const listingCss = [
    'tr.rtsw-hidden{display:none!important}',
    'tr.rtsw-revealed{opacity:.68}',
    'a[data-rtsw-marked]+.rtsw-tags{display:inline;white-space:normal;margin-inline-start:.35em}',
    '.rtsw-tags .rtsw-tag{display:inline-block;margin:.13em .14em;padding:.1em .45em;border-radius:20px;font:700 11px/1.5 system-ui,sans-serif;vertical-align:baseline;white-space:nowrap;letter-spacing:.015em}'
  ].join('\n');
  GM_addStyle(listingCss);
  const panelCss = `
:host{all:initial;position:fixed;right:max(12px,env(safe-area-inset-right));bottom:max(15px,env(safe-area-inset-bottom));z-index:2147483600;color:#eadffd;font:14px/1.45 system-ui,sans-serif;color-scheme:dark;display:flex;flex-direction:column;align-items:flex-end;gap:8px}
  *{box-sizing:border-box} [hidden]{display:none!important}
  .confirm{width:min(380px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;padding:22px;
    border:1px solid #8164a4;border-radius:21px;color:#f7efff;
    background:linear-gradient(145deg,#342444,#21182f);box-shadow:0 18px 60px #08020bc9}
  .confirm::backdrop{background:#120b19a8;backdrop-filter:blur(3px)}
  .confirm-icon{display:grid;place-items:center;width:35px;height:35px;border-radius:12px;
    font-size:19px;font-weight:700;background:#58304b;color:#ffc6df}
  .confirm h2{margin:12px 0 6px;font-size:19px;line-height:1.25}
  .confirm p{margin:0 0 18px;color:#e2cee9;overflow-wrap:anywhere}
  .confirm .confirm-buttons{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:14px}
  .confirm .danger{background:#993c61;border-color:#e47eaa;font-weight:650;color:#fff}
  .confirm button:focus-visible{outline:2px solid #edc9fd;outline-offset:2px}
button,input,textarea,select{font:inherit}
button{color:#eadffd;background:#302640;border:1px solid #55436b;border-radius:10px;padding:7px 10px;cursor:pointer}
button:hover{background:#463359} button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid #ca9cfb;outline-offset:2px}
.trigger{border-radius:999px;background:#392650;border-color:#7956a3;min-height:42px;padding:6px 14px;box-shadow:0 6px 24px #170f2b80;font-weight:700}
.panel{width:min(410px,calc(100vw - 24px));max-height:calc(100vh - 83px);max-height:calc(100dvh - 83px);overflow:auto;border:1px solid #684d84;border-radius:19px;background:#20182c;box-shadow:0 10px 40px #10071bbb;padding:13px}
.head,.actions,.filters,.line,.rowbuttons{display:flex;gap:7px;align-items:center}.head,.line{justify-content:space-between}.head h2{color:#f4eaff;font-size:17px;margin:0}.head button{font-size:17px}
.actions,.filters{flex-wrap:wrap;margin:9px 0}.primary{background:#6b429b;border-color:#9c70cb;font-weight:650}.sub,.meta{color:#c4b5d5;font-size:12px}.meta{overflow-wrap:anywhere}
.rules{display:grid;gap:6px;margin:8px 0}.line{background:#2b2138;border:1px solid #473456;padding:7px 8px;border-radius:11px;gap:8px}.info{min-width:0;flex:1}.info strong{overflow-wrap:anywhere}.dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:7px;border:1px solid #fff7}
.rowbuttons button{padding:5px 7px}.rowbuttons{flex:none}.input,select,textarea{min-width:0;width:100%;border:1px solid #5b486e;border-radius:8px;background:#18111f;color:#f2e7ff;padding:7px 8px}.filters>*{flex:1 1 130px}
form{display:grid;gap:8px;border:1px solid #7956a3;border-radius:11px;padding:9px;margin:8px 0} label{display:grid;gap:3px}input[type=color]{height:38px;min-width:55px;width:100%;border:1px solid #5b486e;border-radius:7px;background:#18111f;padding:2px} .columns{display:grid;grid-template-columns:1fr 1fr auto;gap:7px} textarea{resize:vertical}.err{color:#ffb1b8}.empty{padding:8px;color:#c4b5d5}
`;
  function options(n, arr) { n.replaceChildren(...arr.map(([value, name]) => el('option',{value},name))); }
  function field(name,node) {const l=el('label');l.append(el('span',null,name),node);return l;}
  function change(mutator) {
    const next = mutator(rules).map(clean).filter(Boolean).slice(0,100);
    try { GM_setValue(KEY,next); }
    catch (e) {
      const target=confirmDialog?.open ? confirmError : error;
      target.textContent='Не удалось сохранить правила в Tampermonkey.';
      return false;
    }
    rules = next; compile(); renderRules(); schedule(); return true;
  }
  function openEditor(rule = null) {
    editId = rule?.id ?? '';
    options(scopeInput, [['all','Весь сайт'], ...[...new Set([activeSection,rule?.scope,'1605'].filter(x=>x && x!=='all'))].map(x=>[x,sectionName(x)])]);
    form.name.value = rule?.label || '';
    form.query.value = rule?.query || '';
    form.query.readOnly = Boolean(rule && rule.kind!=='custom');
    presetInfo.hidden = !form.query.readOnly;
    form.mode.value = rule?.mode || 'mark';
    form.color.value = rule?.color || '#9155d4';
    scopeInput.value = rule?.scope ?? activeSection ?? 'all';
    error.textContent=''; editor.hidden=false; form.name.focus();
  }
  function renderRules() {
    if (!list) return;
    const current = filter.value;
    const term = text(search.value).toLowerCase().trim();
    const displayed = rules.filter(r => (current==='everything' || current==='all' && r.scope==='all' ||
      current==='section' && (r.scope==='all' || r.scope===activeSection)) &&
      (!term || text(r.label+' '+r.query).toLowerCase().includes(term)));
    const modeNames={mark:'Подсветка',hide:'Скрыть',off:'Выключено'};
    list.replaceChildren(...displayed.map(r=>{
      const row=el('div',{className:'line'}), info=el('div',{className:'info'});
      const dot=el('span',{className:'dot'});dot.style.backgroundColor=r.color;
      const title=el('strong',null,r.label);
      info.append(dot,title,el('div',{className:'meta'},modeNames[r.mode]+' · '+sectionName(r.scope)));
      const bar=el('div',{className:'rowbuttons'});
      const edit=button('Править','',()=>openEditor(r));
      const del=button('×','',()=>askConfirm('Удалить правило?', '«'+r.label+'» исчезнет из списка, и его фильтр больше не будет действовать.', 'Удалить', del, ()=>{
        if(!change(a=>a.filter(x=>x.id!==r.id))) return false;
        if(editId===r.id)editor.hidden=true;
        return true;
      }));
      del.setAttribute('aria-label','Удалить '+r.label);edit.setAttribute('aria-label','Править '+r.label);
      bar.append(edit,del);row.append(info,bar);return row;
    }));
    if (!displayed.length) list.append(el('div',{className:'empty'},'Здесь пока нет правил.'));
  }
  function showPanel(open) {
    panel.hidden=!open; toggle.setAttribute('aria-expanded',String(open));
    if(open){renderRules();panel.querySelector('.close').focus();}
    else {editor.hidden=true; toggle.focus();}
  }
  function askConfirm(title, message, action, origin, commit) {
    if(confirmDialog.open)return;
    decision={origin,commit};
    confirmTitle.textContent=title;
    confirmText.textContent=message;
    confirmAction.textContent=action;
    confirmError.textContent='';
    confirmDialog.showModal();
    confirmCancel.focus();
  }
  function dismissConfirm(){
    const origin=decision?.origin;
    decision=null;
    confirmDialog.close();
    (origin?.isConnected ? origin : panel.querySelector('.close')).focus();
  }
  function setup() {
    host=el('div',{id:'rtsw-host'});shadow=host.attachShadow({mode:'open'});
    shadow.append(el('style',null,panelCss));
    toggle=button('Метки','trigger',()=>showPanel(panel.hidden));toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls','rtsw-panel');
    panel=el('section',{id:'rtsw-panel',className:'panel',hidden:true});panel.setAttribute('aria-label','Метки RuTracker');
    const head=el('div',{className:'head'});
    const close=button('×','close',()=>showPanel(false));close.setAttribute('aria-label','Закрыть настройки');
    head.append(el('h2',null,'Метки RuTracker'),close);
    status=el('div',{className:'sub'});status.setAttribute('aria-live','polite');
    reveal=button('Показать скрытые','',()=>{revealing=!revealing;schedule();});
    const add=button('+ Правило','primary',()=>openEditor());
    const actions=el('div',{className:'actions'});actions.append(add,reveal);
    filter=el('select');filter.setAttribute('aria-label','Область просмотра правил');
    options(filter,[['section','На этой странице'],['everything','Все правила'],['all','На весь сайт']]);
    search=el('input',{className:'input',type:'search',placeholder:'Найти правило'});search.setAttribute('aria-label','Найти правило');
    filter.addEventListener('change',renderRules);search.addEventListener('input',renderRules);
    const filters=el('div',{className:'filters'});filters.append(filter,search);
    list=el('div',{className:'rules'});
    editor=el('div',{hidden:true});
    const f=el('form');error=el('div',{className:'err'});error.setAttribute('role','alert');
    form={
      name:el('input',{className:'input',required:true,maxLength:48,placeholder:'Например, DLC'}),
      query:el('textarea',{required:true,maxLength:600,rows:2,placeholder:'Например: DLC, доп. контент'}),
      mode:el('select'),
      color:el('input',{type:'color',value:'#9155d4'}),
    };
    scopeInput=el('select');
    options(form.mode,[['mark','Подсветка'],['hide','Скрыть'],['off','Выключено']]);
    const cols=el('div',{className:'columns'});cols.append(field('Действие',form.mode),field('Область',scopeInput),field('Цвет',form.color));
    presetInfo=el('div',{className:'sub',hidden:true},'Готовое правило распознаёт несколько вариантов написания. Для своих слов создай новое правило.');
    const formButtons=el('div',{className:'actions'});
    formButtons.append(el('button',{type:'submit',className:'primary'},'Сохранить'),button('Отмена','',()=>{editor.hidden=true;add.focus();}));
    f.append(field('Название метки',form.name),field('Слова или фразы через запятую',form.query),presetInfo,cols,error,formButtons);
    f.addEventListener('submit',e=>{
      e.preventDefault();
      const old=rules.find(r=>r.id===editId);
      const item=clean({id:old?.id ?? ('custom-'+crypto.randomUUID()),kind:old?.kind ?? 'custom',label:form.name.value,query:form.query.value,mode:form.mode.value,color:form.color.value,scope:scopeInput.value});
      if(!item || item.kind==='custom' && !tokens(item.query).length) { error.textContent='Впиши название и хотя бы одно слово или фразу.';return; }
      if(!old && rules.length>=100){error.textContent='Максимум 100 правил.';return;}
      if(change(a=>old?a.map(r=>r.id===old.id?item:r):[...a,item])){editor.hidden=true;add.focus();}
    });
    editor.append(f);
    const reset=button('Вернуть стандартные','',()=>askConfirm(
      'Вернуть стандартные правила?', 'Твои правила и изменения заменятся исходным набором.', 'Сбросить правила', reset, ()=>{
        if(!change(()=>presets))return false;
        editor.hidden=true;
        return true;
      }));
    panel.append(head,status,actions,editor,filters,list,reset);
    confirmDialog=el('dialog',{className:'confirm'});
    confirmDialog.setAttribute('aria-labelledby','rtsw-confirm-title');
    confirmDialog.setAttribute('aria-describedby','rtsw-confirm-message');
    const icon=el('span',{className:'confirm-icon'},'!');
    icon.setAttribute('aria-hidden','true');
    confirmTitle=el('h2',{id:'rtsw-confirm-title'});
    confirmText=el('p',{id:'rtsw-confirm-message'});
    confirmError=el('div',{className:'err'});
    confirmError.setAttribute('role','alert');
    confirmCancel=button('Отмена','',dismissConfirm);
    confirmAction=button('Продолжить','danger',()=>{
      if(decision?.commit())dismissConfirm();
    });
    const confirmButtons=el('div',{className:'confirm-buttons'});
    confirmButtons.append(confirmCancel,confirmAction);
    confirmDialog.append(icon,confirmTitle,confirmText,confirmError,confirmButtons);
    confirmDialog.addEventListener('cancel',e=>{e.preventDefault();dismissConfirm();});
    shadow.append(panel,toggle,confirmDialog);document.body.append(host);
    shadow.addEventListener('keydown',e=>{
      if(e.key!=='Escape'||panel.hidden||confirmDialog.open)return;
      e.stopPropagation();
      if(!editor.hidden){editor.hidden=true;add.focus();}else showPanel(false);
    });
  }
  const candidates = 'table.vf-tor tr[id^="tr-"] td.vf-col-t-title a.tt-text[href*="viewtopic.php"],tr[id^="t-"] a.topictitle[href*="viewtopic.php"],#topic-list a.topictitle[href*="viewtopic.php"],#topic-list a.tt-text[href*="viewtopic.php"],tr[id^="trs-tr-"] a[href*="viewtopic.php"].tLink, tr[id^="trs-tr-"] a[href*="viewtopic.php"].topictitle, tr[id^="trs-tr-"] a[href*="viewtopic.php"].med, tr[id^="trs-tr-"] td.t-title a[href*="viewtopic.php"]';
  function scan(){
    frame=0;
    if(!document.body) return;
    if(previousHref!==location.href){
      previousHref=location.href;activeSection=section();revealing=false;compile();
      if(list) renderRules();
    }
    const titles=document.querySelectorAll(candidates);
    if(!host && (titles.length || document.querySelector('table.vf-tor, #topic-list, #tor-tbl'))) setup();
    if(!host) return;
    nVisible=0;nHidden=0;
    const seen=new Set();
    for(const a of titles){
      const row=a.closest('tr');
      if(!row || seen.has(row))continue;
      try{
        const u=new URL(a.getAttribute('href'),location.href);
        if(u.origin!==location.origin || !/^\d+$/.test(u.searchParams.get('t') ?? ''))continue;
      }catch{continue;}
      seen.add(row);
      const raw=text(a.textContent);
      const hit=compiled.filter(r=>r.check(raw));
      const hiding=hit.some(r=>r.mode==='hide');
      const hidden=hiding&&!revealing;
      row.classList.toggle('rtsw-hidden',hidden);
      row.classList.toggle('rtsw-revealed',hiding&&revealing);
      if(hidden)nHidden++;else nVisible++;
      const marks=hit.filter(r=>r.mode==='mark'||revealing&&r.mode==='hide');
      const key=JSON.stringify(marks.map(r=>[r.id,r.label,r.color]));
      let prev=rows.get(row);
      if(prev && prev.a!==a){prev.a.removeAttribute('data-rtsw-marked');prev.badges?.remove();prev=null;}
      if(!prev || prev.key!==key || marks.length && !prev.badges?.isConnected){
        prev?.badges?.remove();let badges;
        if(marks.length){
          badges=el('span',{className:'rtsw-tags'});badges.dataset.rtswOwned='1';
          for(const r of marks){const b=el('span',{className:'rtsw-tag'},r.label);
            const rgb=[1,3,5].map(i=>parseInt(r.color.slice(i,i+2),16)/255);
            const luminance=rgb.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
            b.style.backgroundColor=r.color;b.style.color=luminance>.179?'#111':'#fff';badges.append(b);}
          a.dataset.rtswMarked='1';a.after(badges);
        } else a.removeAttribute('data-rtsw-marked');
        rows.set(row,{a,badges,key});
      }
    }
    for(const [row,prev] of rows)if(!seen.has(row)){
      row.classList.remove('rtsw-hidden','rtsw-revealed');prev.a.removeAttribute('data-rtsw-marked');prev.badges?.remove();rows.delete(row);
    }
    const toggleLabel='Метки'+(nHidden?' · '+nHidden:'');
    if(toggle.textContent!==toggleLabel)toggle.textContent=toggleLabel;
    const label=(activeSection?sectionName(activeSection):'Без одного раздела')+' · Видно '+nVisible+' · Скрыто '+nHidden;
    if(status.textContent!==label) status.textContent=label;
    const revealLabel=revealing?'Снова скрыть':'Показать скрытые';
    if(reveal.textContent!==revealLabel)reveal.textContent=revealLabel;
    reveal.disabled=!revealing&&!nHidden;
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(scan);}
  new MutationObserver(records=>{
    if(records.some(r=>{
      const t=r.target.nodeType===1?r.target:r.target.parentElement;
      if(t?.closest('#rtsw-host,[data-rtsw-owned]'))return false;
      if(r.type==='childList'){
        const changed=[...r.addedNodes,...r.removedNodes];
        if(changed.length && changed.every(n=>n.nodeType===1&&n.matches('[data-rtsw-owned],#rtsw-host')))return false;
      }
      return true;
    }))schedule();
  }).observe(document,{subtree:true,childList:true,characterData:true});
  addEventListener('popstate',schedule);
  schedule();
})();
