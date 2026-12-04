import {
  projects, fields, groups, hints, types, natures, proofs, confidence, statuses, vocabularies,
  fold, dateLocal, dateText, split, optionsOf, emptyData, normalize, bundle, validateCards, mergeCards,
  toCSV, fromCSV, current, search, reuse
} from './model.js';
import {configured, user, login, logout, rpc} from './api.js';

const root = document.querySelector('#app');
const notice = document.querySelector('#notice');
const routes = {
  accueil:['Tableau de bord','▦'], fiches:['Fiches','▤'], decisions:['Décisions','◇'],
  chrono:['Chronologie','◷'], matrice:['Matrice de réutilisation','▧'], transfert:['Import / export','⇄']
};
const esc = value => String(value ?? '').replace(/[&<>"']/g,char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const badge = (text, tone='neutral') => `<span class="badge ${tone}">${esc(text)}</span>`;
const icon = value => `<span class="icon" aria-hidden="true">${value}</span>`;
const cardHref = id => '#fiche/' + encodeURIComponent(id);
const projectHref = name => '#projet/' + encodeURIComponent(name);
let cards = [];
let mode = '';
let query = '';
let filters = {};
let navigationOpen = false;
let demoReady = false;
let noticeTimer;
let draftDirty = false;
let needsReload = false;
let sessionEpoch = 0;
let lastHash = location.hash || '#accueil';
const projectColors = ['green','violet','blue','gold','rose','teal','slate'];
const projectColor = name => projectColors[(projects.indexOf(name) + projectColors.length) % projectColors.length];
const active = entries => entries.filter(row => row.data.status !== 'archive');
const due = row => row.data.review && row.data.review <= dateLocal();
const entries = () => current(cards);
const projectNames = () => [...new Set([...projects,...optionsOf(entries(),'project')])];
const mark = (name, value) => esc(vocabularies[name]?.[value] ?? value);
const navItems = Object.entries(routes).map(([id,[label,symbol]]) => ({id,label,symbol}));

function setNotice(text, error = false) {
  notice.textContent = text;
  notice.className = text ? 'toast ' + (error ? 'toast-error' : '') : '';
  clearTimeout(noticeTimer);
  if (text) noticeTimer = setTimeout(() => setNotice(''), error ? 8000 : 4200);
}
function getRoute() {
  const [page, ...rest] = (location.hash.slice(1) || 'accueil').split('/');
  let id;
  try { id = decodeURIComponent(rest.join('/')); } catch { id = ''; }
  return {page,id};
}
function go(hash) {
  if (location.hash === '#' + hash) render();
  else location.hash = hash;
}
function heading(title, description = '', actions = '') {
  return `<header class="page-head"><div><h1>${esc(title)}</h1>${description ? `<p>${esc(description)}</p>` : ''}</div>${actions}</header>`;
}
const add = (project='') => `<a class="button primary" href="#nouvelle${project ? '/' + encodeURIComponent(project) : ''}">＋ Nouvelle fiche</a>`;
const blank = (text, action='') => `<div class="blank"><p>${esc(text)}</p>${action}</div>`;
const options = (values, selected, all='') => {
  const entries = Array.isArray(values) ? values.map(value => [value,value]) : Object.entries(values);
  return (all ? `<option value="">${esc(all)}</option>` : '') +
    entries.map(([value,label]) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`).join('');
};
const rowButton = (row, extra='') => `<a class="record-row" href="${cardHref(row.id)}">
  <span class="record-glyph ${projectColor(row.data.project)}">${icon(row.data.type === 'decision' ? '◇' : row.data.type === 'erreur' ? '!' : '▤')}</span>
  <span class="record-cell"><strong>${esc(row.data.title)}</strong><small>${esc(row.data.project)} · ${esc(types[row.data.type])}</small></span>
  <span class="record-extra">${extra || esc(dateText(row.at))}</span></a>`;
const listRows = (rows, message, extra = () => '') => rows.length ? rows.map(row => rowButton(row,extra(row))).join('') : blank(message);
function countLabel(value, singular='fiche', plural='fiches') { return `${value} ${value === 1 ? singular : plural}`; }

function dashboard() {
  const all = entries();
  const live = active(all);
  const recent = [...all].sort((a,b) => Date.parse(b.at) - Date.parse(a.at));
  const review = live.filter(row => row.data.status === 'verifier' || due(row))
    .sort((a,b) => (a.data.review || '9999').localeCompare(b.data.review || '9999'));
  const errors = live.filter(row => row.data.type === 'erreur');
  const decisions = live.filter(row => row.data.nature === 'validation');
  const topics = live.filter(row => row.data.status === 'approfondir');
  const actions = live.filter(row => row.data.action)
    .sort((a,b) => (a.data.actionDate || '9999').localeCompare(b.data.actionDate || '9999'));
  const overview = [
    ['Révisions dues',live.filter(due).length,'◷','gold','#suivi/revisions'],
    ['Erreurs à éviter',errors.length,'!','rose','#suivi/erreurs'],
    ['Décisions validées',decisions.length,'◇','violet','#suivi/decisions'],
    ['Prochaines actions',actions.length,'✓','green','#suivi/actions']
  ];
  const section = (title, items, href, empty, format) => `<section class="panel">
    <div class="panel-head"><h2>${title}</h2><a href="${href}">Voir tout</a></div>
    ${listRows(items.slice(0,4),empty,format)}</section>`;
  return heading('Tableau de bord','Retrouve tes expériences, tes décisions et ce que tu veux réutiliser.',add()) +
    `<div class="overview">${overview.map(([label,count,symbol,tone,href]) => `<a class="stat panel" href="${href}"><span class="record-glyph ${tone}">${icon(symbol)}</span><strong>${count}</strong><span>${label}</span></a>`).join('')}</div>
    <div class="dashboard-grid">
      ${section('Ajouts récents',recent,'#fiches','Tes nouvelles fiches apparaîtront ici.')}
      ${section('Points à vérifier',review,'#suivi/verifier','Aucun point à vérifier.',row => row.data.review ? badge(dateText(row.data.review),due(row)?'gold':'neutral') : badge('À vérifier','gold'))}
      ${section('Prochaines actions',actions,'#suivi/actions','Aucune action planifiée.',row => esc(row.data.action) + (row.data.actionDate ? ' · ' + esc(dateText(row.data.actionDate)) : ''))}
      ${section('Erreurs à éviter',errors,'#suivi/erreurs','Aucune erreur consignée.')}
      ${section('Décisions réutilisables',decisions,'#suivi/decisions','Aucune décision validée.')}
      ${section('Sujets à approfondir',topics,'#suivi/approfondir','Aucun sujet à approfondir.')}
    </div>`;
}
function filterControls(project='', fixedType='') {
  const all = entries();
  const filter = (key,label,values,placeholder) => `<label class="control"><span>${label}</span><select name="${key}">${options(values,filters[key],placeholder)}</select></label>`;
  return `<form id="filters" class="filters panel">
    ${project ? '' : filter('project','Projet',projectNames(),'Tous les projets')}
    ${filter('domain','Domaine',optionsOf(all,'domain'),'Tous les domaines')}
    ${fixedType ? '' : filter('type','Type',types,'Tous les types')}
    ${filter('status','Statut',statuses,'Tous les statuts')}
    ${filter('nature','Nature',natures,'Toutes les natures')}
    ${filter('proof','Niveau de preuve',proofs,'Tous les niveaux')}
    ${['from','to'].map((key,i) => `<label class="control"><span>${i ? 'Au' : 'Du'}</span><input type="date" name="${key}" value="${esc(filters[key])}"></label>`).join('')}
    <button class="button ghost" type="reset">Effacer les filtres</button>
    </form>`;
}
function listing(page,project='') {
  const titles = { fiches:'Toutes les fiches', decisions:'Registre des décisions', chrono:'Chronologie', projet:project };
  const hints = {fiches:'Recherche et filtre dans tous tes espaces.',decisions:'Consulte les choix, leurs justifications et chaque version.',chrono:'Parcours les expériences dans l’ordre où elles se sont produites.',projet:'Fiches et décisions de cet espace.'};
  return heading(titles[page],hints[page],add(page === 'projet' ? project : '')) +
    filterControls(project,page === 'decisions' ? 'decision' : '') + '<div id="results"></div>';
}
function showResults() {
  const container = document.querySelector('#results');
  if (!container) return;
  const {page,id} = getRoute();
  const applied = {...filters};
  if (page === 'projet') applied.project = id;
  if (page === 'decisions') applied.type = 'decision';
  const results = search(entries(),query,applied);
  let rows;
  if (page === 'chrono') {
    const months = new Map();
    for (const row of [...results].sort((a,b) => b.data.date.localeCompare(a.data.date) || Date.parse(b.at) - Date.parse(a.at))) {
      const month = row.data.date.slice(0,7);
      if (!months.has(month)) months.set(month,[]);
      months.get(month).push(row);
    }
    rows = [...months].map(([month,items]) => {
      const title = new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month + '-01'));
      return `<section class="panel timeline"><div class="panel-head"><h2>${esc(title)}</h2></div>${items.map(row => rowButton(row,esc(dateText(row.data.date)))).join('')}</section>`;
    }).join('');
  } else {
    rows = results.map(row => rowButton(row,page === 'decisions'
      ? badge('v' + row.version) + badge(natures[row.data.nature],row.data.nature === 'validation' ? 'green' : 'neutral')
      : badge(statuses[row.data.status],row.data.status === 'verifier' ? 'gold' : 'neutral') + badge(natures[row.data.nature]))).join('');
    if (rows) rows = `<section class="panel records">${rows}</section>`;
  }
  container.innerHTML = `<p class="result-count" role="status">${countLabel(results.length)}${query ? ' · « ' + esc(query) + ' »' : ''}</p>` +
    (rows || `<section class="panel">${blank('Aucune fiche pour cette sélection.')}</section>`);
}
const followViews = {
  verifier:['Points à vérifier',row => row.data.status === 'verifier' || due(row)],
  revisions:['Révisions dues',due],
  erreurs:['Erreurs à éviter',row => row.data.type === 'erreur'],
  decisions:['Décisions réutilisables',row => row.data.nature === 'validation'],
  approfondir:['Sujets à approfondir',row => row.data.status === 'approfondir'],
  actions:['Prochaines actions',row => !!row.data.action]
};
function follow(id) {
  if (!Object.hasOwn(followViews,id)) return unavailable();
  const [title,predicate] = followViews[id];
  const rows = active(entries()).filter(predicate);
  if (id === 'actions') rows.sort((a,b) => (a.data.actionDate || '9999').localeCompare(b.data.actionDate || '9999'));
  if (id === 'revisions' || id === 'verifier') rows.sort((a,b) => (a.data.review || '9999').localeCompare(b.data.review || '9999'));
  const format = row => {
    if (id === 'actions') return esc(row.data.action) + (row.data.actionDate ? ' · ' + esc(dateText(row.data.actionDate)) : '');
    if (id === 'revisions' || id === 'verifier') return row.data.review ? badge(dateText(row.data.review),'gold') : '';
    return '';
  };
  return heading(title,countLabel(rows.length),'<a class="button ghost" href="#accueil">Tableau de bord</a>') +
    `<section class="panel">${listRows(rows,'Aucune fiche dans ce suivi.',format)}</section>`;
}
function unavailable() {
  return heading('Page indisponible') + `<section class="panel">${blank('Cette fiche ou page n’est pas accessible.', '<a href="#accueil">Revenir au tableau de bord</a>')}</section>`;
}
function textLinks(value) {
  const parts = value.split(/(https?:\/\/[^\s<>"']+)/i);
  return parts.map((part,index) => index % 2
    ? `<a href="${esc(part)}" target="_blank" rel="noopener noreferrer">${esc(part)}</a>`
    : esc(part)).join('');
}
function detail(id) {
  const card = cards.find(item => item.id === id);
  if (!card) return unavailable();
  const version = card.versions.at(-1), {data} = version;
  const linked = entries().filter(other => data.links.includes(other.id) || other.data.links.includes(id));
  const dateTerms = `<div><dt>Date de l’expérience</dt><dd>${dateText(data.date)}</dd></div><div><dt>Dernière version</dt><dd>v${version.version} · ${dateText(version.at)}</dd></div>`;
  return `<a href="#fiches" class="back">Toutes les fiches</a>` +
    heading(data.title,'',`<a class="button primary" href="#modifier/${id}">Modifier la fiche</a>`) +
    `<div class="badge-row"><a href="${projectHref(data.project)}">${badge(data.project,projectColor(data.project))}</a>${badge(types[data.type])}${badge(natures[data.nature],data.nature === 'validation' || data.nature === 'fait' ? 'green' : 'neutral')}${badge(statuses[data.status])}</div>
    <div class="detail-grid"><div>
    ${groups.filter(([name]) => name !== 'Suivi').map(([name,keys]) => {
      const use = keys.filter(key => name === 'Contenu' || !['type','nature','status'].includes(key));
      return `<section class="panel detail-section"><h2>${name}</h2><dl class="${name === 'Classement' ? 'meta-grid' : 'prose-grid'}">
      ${name === 'Classement' ? dateTerms : ''}${use.map(key => `<div><dt>${fields[key]}</dt><dd>${key === 'tags' ? data.tags.map(tag => badge(tag)).join(' ') || '—' : key === 'sources' ? textLinks(data[key]) || '—' : mark(key,data[key]) || '—'}</dd></div>`).join('')}</dl></section>`;
    }).join('')}
    <section class="panel"><div class="panel-head"><h2>Fiches liées</h2></div>${listRows(linked,'Aucun lien avec une autre fiche.')}</section>
    </div><aside>
      <section class="panel detail-section"><h2>Suivi</h2><dl class="prose-grid"><div><dt>Prochaine action</dt><dd>${esc(data.action) || '—'}</dd></div>
      <div><dt>Échéance de l’action</dt><dd>${dateText(data.actionDate)}</dd></div>
      <div><dt>Réviser le</dt><dd>${dateText(data.review)} ${due(version) ? badge('À réviser','gold') : ''}</dd></div></dl>
      ${data.review ? `<button class="button ghost" data-calendar="${id}">Ajouter au calendrier</button>` : ''}</section>
      <section class="panel"><div class="panel-head"><h2>Historique</h2></div>
      ${[...card.versions].reverse().map(row => `<a class="version-row" href="#version/${id}/${row.version}"><strong>Version ${row.version}</strong><small>${dateText(row.at)}</small><span>${esc(row.data.change) || (row.version === 1 ? 'Création' : 'Modification')}</span></a>`).join('')}</section>
    </aside></div>`;
}
function historyView(id) {
  const [cardId,number] = id.split('/');
  const card = cards.find(item => item.id === cardId);
  const row = card?.versions.find(version => version.version === Number(number));
  if (!row) return unavailable();
  const currentVersion = card.versions.at(-1).version;
  return `<a class="back" href="${cardHref(card.id)}">Revenir à la fiche</a>` +
    heading('Version ' + row.version + ' · ' + row.data.title, dateText(row.at),
      row.version < currentVersion ? `<a class="button ghost" href="#reprendre/${card.id}/${row.version}">Reprendre dans une nouvelle version</a>` : '') +
    `<section class="panel detail-section"><dl class="prose-grid version-fields">${Object.keys(fields).map(key => {
      const value = row.data[key];
      const display = key === 'links' ? value.map(id => {
        const label = entries().find(item => item.id === id)?.data.title || 'Fiche liée';
        return `<a href="${cardHref(id)}">${esc(label)}</a>`;
      }).join(' · ') : key === 'sources' ? textLinks(value) : Array.isArray(value) ? esc(value.join(', ')) : mark(key,value);
      return `<div><dt>${fields[key]}</dt><dd>${display || '—'}</dd></div>`;
    }).join('')}</dl></section>`;
}
const longFields = new Set(['context','problem','solution','alternatives','sources','limits','consequences','examples','action']);
function input(key,value,required=false) {
  const label = fields[key] + (required ? ' *' : '');
  const attr = `name="${key}"${required ? ' required' : ''}`;
  if (vocabularies[key]) return `<label class="control"><span>${label}</span><select ${attr}>${options(vocabularies[key],value)}</select></label>`;
  if (longFields.has(key)) return `<div class="control"><label for="field-${key}">${label}</label><textarea id="field-${key}" aria-describedby="hint-${key}" rows="3" maxlength="10000" ${attr}>${esc(value)}</textarea><small id="hint-${key}" data-hint="${key}"></small></div>`;
  const kind = ['date','review','actionDate'].includes(key) ? 'date' : 'text';
  const extra = key === 'project' ? ' list="project-list"' : key === 'tags' ? ' placeholder="Sépare les tags par des virgules"' : '';
  return `<label class="control"><span>${label}</span><input type="${kind}" maxlength="${key === 'tags' || key === 'change' ? '10000' : '160'}" ${attr}${extra} value="${esc(Array.isArray(value) ? value.join(', ') : value)}"></label>`;
}
function editor(page,id) {
  const [cardId, versionNo] = id.split('/');
  const card = page === 'nouvelle' ? null : cards.find(item => item.id === cardId);
  const last = card?.versions.at(-1);
  const previous = versionNo ? card?.versions.find(row => row.version === Number(versionNo)) : last;
  if (page !== 'nouvelle' && !previous) return unavailable();
  const data = previous ? {...previous.data, change: page === 'reprendre' ? 'Reprise de la version ' + versionNo : ''} :
    emptyData({ project:id || '' });
  const related = entries().filter(row => row.id !== card?.id).sort((a,b) => a.data.title.localeCompare(b.data.title,'fr'));
  return `<a href="${card ? cardHref(card.id) : '#fiches'}" class="back">${card ? 'Revenir à la fiche' : 'Toutes les fiches'}</a>` +
    heading(card ? 'Nouvelle version' : 'Nouvelle fiche',card ? 'Chaque enregistrement ajoute une version à l’historique.' : 'Le modèle de saisie s’adapte au type de fiche choisi.') +
    `<form id="editor" data-card="${card?.id ?? ''}" data-expected="${last?.version ?? 0}">
    <section class="panel detail-section"><div class="form-grid">
      ${input('title',data.title,true)}${input('project',data.project,true)}${input('date',data.date,true)}
      <datalist id="project-list">${options(projectNames(),null)}</datalist>
    </div></section>
    ${groups.map(([name,keys]) => `<section class="panel detail-section"><h2>${name}</h2><div class="form-grid">${keys.map(key => input(key,data[key])).join('')}</div></section>`).join('')}
    <section class="panel detail-section"><h2>Fiches liées</h2>
      ${related.length ? `<label class="control"><span>Rechercher une fiche à relier</span><input id="link-search" type="search" placeholder="Titre ou projet"></label>
      <div class="link-options">${related.map(item => `<label class="link-option"><input type="checkbox" name="links" value="${item.id}" ${data.links.includes(item.id) ? 'checked' : ''}><span>${esc(item.data.title)}<small>${esc(item.data.project)}</small></span></label>`).join('')}</div>` : '<p class="muted">Les autres fiches pourront être liées ici.</p>'}
    </section>
    ${card ? `<section class="panel detail-section">${input('change',data.change,true)}</section>` : ''}
    <div class="editor-footer"><div id="form-error" class="error" role="alert"></div><a class="button ghost" href="${card ? cardHref(card.id) : '#fiches'}">Annuler</a><button type="submit" class="button primary">${card ? 'Enregistrer la version' : 'Enregistrer la fiche'}</button></div>
    </form>`;
}
function matrix() {
  return heading('Matrice de réutilisation','Repère les fiches d’autres projets qui peuvent t’aider sur un sujet précis.') +
    `<form id="matrix" class="panel filters matrix-form">
    <label class="control"><span>Projet cible</span><input name="target" list="matrix-projects" placeholder="Projet existant ou nouveau"></label>
    <datalist id="matrix-projects">${options(projectNames(),null)}</datalist>
    <label class="control"><span>Problème, tâche ou compétence</span><input name="words" placeholder="Ex. revue de projet, synchronisation"></label>
    <button class="button primary">Comparer</button>
    <label class="control"><span>Projet source</span><select name="source">${options(projectNames(),'','Tous les projets')}</select></label>
    <label class="control"><span>Niveau de preuve</span><select name="proof">${options(proofs,'','Tous les niveaux')}</select></label>
    </form><div id="matrix-results"></div>`;
}
function matrixResults(form) {
  const formData = new FormData(form);
  const data = Object.fromEntries(formData);
  const target = projectNames().find(project => fold(project) === fold(data.target.trim())) || data.target.trim();
  const out = document.querySelector('#matrix-results');
  if (!target && !data.words.trim()) {
    out.innerHTML = `<section class="panel">${blank('Indique un projet cible ou décris ce que tu cherches.')}</section>`;
    return;
  }
  const matches = reuse(entries(),target,data.words).filter(row =>
    (!data.source || row.data.project === data.source) && (!data.proof || row.data.proof === data.proof));
  out.innerHTML = `<p class="result-count">${countLabel(matches.length,'correspondance','correspondances')}</p>` +
    (matches.length ? `<div class="table-wrap panel"><table><thead><tr><th>Connaissance</th><th>Projet source</th><th>Pourquoi la consulter</th><th>Preuve</th></tr></thead><tbody>
    ${matches.map(row => `<tr><td><a href="${cardHref(row.id)}">${esc(row.data.title)}</a><small>${esc(natures[row.data.nature])}</small></td><td>${esc(row.data.project)}</td><td>${row.reasons.map(reason => badge(reason.label)).join(' ')}</td><td>${esc(proofs[row.data.proof])}</td></tr>`).join('')}
    </tbody></table></div>` : `<section class="panel">${blank('Aucune correspondance dans les fiches actives.')}</section>`);
}
function transfer() {
  const versions = cards.reduce((total,card) => total + card.versions.length,0);
  return heading('Import et export',countLabel(cards.length) + ' · ' + countLabel(versions,'version','versions')) +
    `<div class="dashboard-grid"><section class="panel detail-section"><h2>Exporter le carnet</h2>
    <p>Les deux formats conservent les fiches, leurs liens et chaque version. Garde le JSON pour la restauration et utilise le CSV pour un tableur.</p>
    <div class="button-row"><button data-export="json" class="button primary">Exporter en JSON</button><button data-export="csv" class="button ghost">Exporter en CSV</button></div></section>
    <section class="panel detail-section"><h2>Importer un export</h2>
    <p>Le carnet ajoute les versions manquantes. Si une version du fichier diffère de la version enregistrée au même numéro, l’import s’arrête.</p>
    <form id="import"><label class="control"><span>Fichier JSON ou CSV</span><input type="file" name="file" accept=".json,.csv,application/json,text/csv" required></label>
    <div id="import-summary" aria-live="polite"></div><button class="button primary" type="submit">Vérifier le fichier</button></form></section></div>`;
}
function shell(content) {
  const {page,id} = getRoute();
  const account = mode === 'demo' ? 'Démonstration' : user()?.email || 'Compte privé';
  const nav = navItems.map(({id:navId,label,symbol}) => `<a href="#${navId}"${navId === page ? ' aria-current="page"' : ''}>${icon(symbol)}${label}</a>`).join('');
  const spaces = projectNames().map(name => `<a href="${projectHref(name)}"${page === 'projet' && id === name ? ' aria-current="page"' : ''}><span class="project-dot ${projectColor(name)}"></span>${esc(name)}</a>`).join('');
  return `<div class="shell">
    <aside class="sidebar ${navigationOpen ? 'is-open' : ''}" id="navigation">
      <a class="brand" href="#accueil"><img src="./favicon.svg" alt="" width="42" height="42"><span><strong>Carnet REX</strong><small>Base de connaissances</small></span></a>
      <nav class="navigation" aria-label="Vues du carnet">${nav}</nav>
      <div class="spaces"><h2>Projets</h2><nav aria-label="Espaces projets">${spaces}</nav></div>
      <div class="account"><div class="account-mark">${icon('●')}</div><div><strong>${esc(account)}</strong><button class="link" data-sign-out>${mode === 'demo' ? 'Quitter la démo' : 'Se déconnecter'}</button></div></div>
    </aside>
    <div class="workspace"><header class="topbar"><button class="button ghost menu-toggle" data-menu aria-controls="navigation" aria-expanded="${navigationOpen}" aria-label="Menu">☰</button>
      <form class="global-search" role="search" id="search"><span aria-hidden="true">⌕</span><input aria-label="Recherche globale" type="search" placeholder="Rechercher dans le carnet" value="${esc(query)}"></form>
      <div class="session-label"><span></span>${mode === 'demo' ? 'Mode démo' : 'Espace privé'}</div></header>
      <main id="main" tabindex="-1">${mode === 'demo' ? '<div class="demo-banner">Démonstration · Exemples fictifs. Les modifications restent dans cet onglet jusqu’au rechargement.</div>' : ''}
      ${needsReload ? '<div class="demo-banner">La mise à jour des données a échoué. <button class="link" data-reload>Recharger les fiches</button></div>' : ''}${content}</main>
    </div></div>`;
}
function loginPage(error='',busy=false) {
  root.innerHTML = `<main class="login" id="main" tabindex="-1"><section class="panel sign-in">
    <a class="brand" href="./"><img src="./favicon.svg" alt="" width="50" height="50"><strong>Carnet REX</strong></a>
    <h1>${configured ? 'Ouvrir mon carnet' : 'Base de connaissances'}</h1>
    ${configured ? `<form id="login"><label class="control"><span>Adresse e-mail</span><input name="email" type="email" autocomplete="username" required></label>
      <label class="control"><span>Mot de passe</span><input name="password" type="password" autocomplete="current-password" required></label>
      <p class="error" role="alert">${esc(error)}</p><button class="button primary" ${busy ? 'disabled' : ''}>${busy ? 'Connexion…' : 'Se connecter'}</button></form>`
      : '<p>La connexion privée doit être configurée avant d’enregistrer des fiches personnelles.</p><button class="button primary" data-demo>Essayer avec des exemples</button>'}
  </section></main>`;
}
function render() {
  draftDirty = false;
  lastHash = location.hash || '#accueil';
  if (!mode) return loginPage();
  const {page,id} = getRoute();
  let content = '';
  if (page === 'accueil') content = dashboard();
  else if (['fiches','decisions','chrono','projet'].includes(page)) content = listing(page,id);
  else if (page === 'fiche') content = detail(id);
  else if (page === 'version') content = historyView(id);
  else if (['nouvelle','modifier','reprendre'].includes(page)) content = editor(page,id);
  else if (page === 'suivi') content = follow(id);
  else if (page === 'matrice') content = matrix();
  else if (page === 'transfert') content = transfer();
  else content = unavailable();
  root.innerHTML = shell(content);
  showResults();
  const form = document.querySelector('#editor');
  if (form) updateHints(form);
}
function updateHints(form) {
  const tips = hints[form.elements.type.value] ?? {};
  for (const el of form.querySelectorAll('[data-hint]')) el.textContent = tips[el.dataset.hint] ?? '';
}
async function loadCards() {
  const data = await rpc('rex_read');
  return validateCards(bundle(data));
}
async function openPrivate() {
  cards = await loadCards();
  mode = 'private';
  render();
}
function demo() {
  const sample = [
    {title:'Vérifier une reprise après coupure réseau',project:projects[0],domain:'Qualité',skill:'Validation',type:'methode',
      proof:'interne',status:'verifier',review:dateLocal(),tags:['tests','synchronisation'],problem:'Comment vérifier que les brouillons survivent à une coupure ?',solution:'Créer une fiche fictive, couper le réseau, puis rétablir la connexion.'},
    {title:'Comparer deux ouvertures à périmètre égal',project:projects[1],domain:'Qualité',skill:'Validation',type:'decision',nature:'validation',
      tags:['tests','lecture'],solution:'Comparer deux extraits de longueur proche avec la même grille.',context:'Exemple fictif d’une comparaison de scènes.'},
    {title:'Éviter de valider une modification sans trace',project:projects[2],domain:'Qualité',skill:'Validation',type:'erreur',
      tags:['tests','traçabilité'],solution:'Noter le point modifié et le résultat observé.',action:'Préparer une grille de revue courte',actionDate:dateLocal()},
    {title:'Essayer un rituel oral de cinq minutes',project:projects[3],type:'experience',status:'approfondir',
      tags:['routine','oral'],problem:'Comment pratiquer régulièrement quand le temps est limité ?'},
    {title:'Noter le ressenti après une sortie',project:projects[4],type:'rex',date:'2026-11-29',tags:['routine','entraînement']},
    {title:'Comparer le coût sur trois ans',project:projects[5],type:'methode',tags:['achat','budget'],
      solution:'Additionner le prix, les consommables et un entretien plausible.'}
  ];
  const ids = sample.map(() => crypto.randomUUID());
  cards = sample.map((row,i) => ({id:ids[i],versions:[{
    version:1, at:new Date(Date.now() - i * 86400000).toISOString(),
    data:emptyData({...row,links:i === 1 ? [ids[0]] : []})
  }]}));
  demoReady = true;
}
function download(name,content,type) {
  const url = URL.createObjectURL(new Blob([content],{type}));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url),2000);
}
function calendar(id) {
  const row = entries().find(item => item.id === id);
  if (!row?.data.review) return;
  const stamp = new Date().toISOString().replaceAll(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
  const date = row.data.review.replaceAll('-','');
  const lines = [
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Carnet REX//FR','BEGIN:VEVENT','UID:' + id + '-' + date + '@carnet-rex',
    'DTSTAMP:' + stamp,'DTSTART:' + date + 'T090000','SUMMARY:Réviser une fiche du Carnet REX',
    'BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:Réviser une fiche du Carnet REX',
    'END:VALARM','END:VEVENT','END:VCALENDAR',''
  ];
  download('rappel-carnet-rex-' + date + '.ics',lines.join('\r\n'),'text/calendar;charset=utf-8');
}

async function submitEditor(form) {
  const values = new FormData(form);
  const id = form.dataset.card || crypto.randomUUID();
  const expected = Number(form.dataset.expected);
  const save = form.querySelector('[type=submit]');
  const danger = form.querySelector('#form-error');
  save.disabled = true;
  danger.textContent = '';
  const epoch = sessionEpoch;
  try {
    const data = normalize({...Object.fromEntries(values),tags:split(values.get('tags')),links:values.getAll('links')});
    const card = cards.find(item => item.id === id);
    let version = {version:expected + 1,at:new Date().toISOString(),data};
    if (mode === 'private') version = await rpc('rex_save',{card:id,expected,doc:data});
    else if (expected >= 500) throw Error('Limite de 500 versions atteinte.');
    if (epoch !== sessionEpoch) return;
    if (card) card.versions.push(version);
    else cards.push({id,versions:[version]});
    draftDirty = false;
    go('fiche/' + id);
    setNotice(expected ? 'Nouvelle version enregistrée.' : 'Fiche enregistrée.');
  } catch (error) {
    if (epoch !== sessionEpoch) return;
    danger.textContent = error.message;
    if (error.status === 409) {
      needsReload = true;
      danger.textContent += ' Copie les modifications en cours avant de recharger.';
    }
  } finally { save.disabled = false; }
}
async function submitImport(form) {
  const file = form.elements.file.files[0];
  const message = form.querySelector('#import-summary');
  const button = form.querySelector('button');
  if (!file) return;
  button.disabled = true;
  const epoch = sessionEpoch;
  try {
    if (file.size > 5000000) throw Error('Le fichier dépasse la limite de 5 Mo.');
    const content = await file.text();
    const incoming = file.name.toLowerCase().endsWith('.csv') ? fromCSV(content) : validateCards(JSON.parse(content));
    const merged = mergeCards(cards,incoming);
    const total = merged.reduce((sum,card) => sum + card.versions.length,0) - cards.reduce((sum,card) => sum + card.versions.length,0);
    if (!total) {
      message.textContent = 'Aucune nouvelle version à importer.';
      return;
    }
    if (!form.dataset.confirmed) {
      form.dataset.confirmed = 'yes';
      message.textContent = countLabel(total,'version à ajouter','versions à ajouter') + '.';
      button.textContent = 'Confirmer l’import';
      return;
    }
    if (mode === 'private') {
      await rpc('rex_import',{payload:incoming});
      if (epoch !== sessionEpoch) return;
      needsReload = true;
      const fresh = await loadCards();
      if (epoch !== sessionEpoch) return;
      cards = fresh;
      needsReload = false;
    } else cards = merged;
    if (epoch !== sessionEpoch) return;
    render();
    setNotice('Import terminé.');
  } catch (error) {
    if (epoch !== sessionEpoch) return;
    message.textContent = needsReload ? 'Import enregistré. Recharge les fiches pour les consulter.' : error.message;
    if (needsReload) render();
  } finally { button.disabled = false; }
}
document.querySelector('.skip').addEventListener('click',event => {
  event.preventDefault();
  document.querySelector('#main')?.focus();
});
root.addEventListener('submit',async event => {
  const form = event.target;
  event.preventDefault();
  if (form.id === 'login') {
    const data = new FormData(form);
    loginPage('',true);
    try {
      await login(String(data.get('email')).trim(),data.get('password'));
      await openPrivate();
    } catch (error) {
      if (user()) logout();
      loginPage(error.status === 400 || error.status === 401 ? 'E-mail ou mot de passe incorrect.' : error.message);
    }
  } else if (form.id === 'editor') await submitEditor(form);
  else if (form.id === 'matrix') matrixResults(form);
  else if (form.id === 'import') await submitImport(form);
  else if (form.id === 'search' && getRoute().page !== 'fiches') go('fiches');
});
root.addEventListener('change',event => {
  const form = event.target.form;
  if (form?.id === 'filters') {
    filters = Object.fromEntries(new FormData(form));
    showResults();
  } else if (form?.id === 'editor' && event.target.name === 'type') updateHints(form);
  else if (form?.id === 'import') {
    delete form.dataset.confirmed;
    form.querySelector('button').textContent = 'Vérifier le fichier';
    form.querySelector('#import-summary').textContent = '';
  }
});
root.addEventListener('reset',event => {
  if (event.target.id !== 'filters') return;
  event.preventDefault();
  filters = {};
  if (query) {
    query = '';
    root.querySelector('#search input').value = '';
  }
  for (const control of event.target.elements) if (control.name) control.value = '';
  showResults();
});
root.addEventListener('input',event => {
  const form = event.target.form;
  if (form?.id === 'search') {
    query = event.target.value;
    if (getRoute().page === 'fiches') showResults();
    else if (query) {
      if (draftDirty && !confirm('Quitter la fiche et perdre les modifications non enregistrées ?')) return;
      history.replaceState(null,'','#fiches');
      lastHash = '#fiches';
      const main = root.querySelector('#main');
      const temp = document.createElement('div');
      filters = {};
      draftDirty = false;
      navigationOpen = false;
      temp.innerHTML = shell(listing('fiches'));
      main.innerHTML = temp.querySelector('#main').innerHTML;
      root.querySelector('.sidebar').classList.remove('is-open');
      root.querySelector('[data-menu]').setAttribute('aria-expanded','false');
      root.querySelector('[aria-current=page]')?.removeAttribute('aria-current');
      root.querySelector('.navigation a[href="#fiches"]')?.setAttribute('aria-current','page');
      showResults();
    }
  } else if (form?.id === 'editor') {
    if (event.target.id === 'link-search') {
      const term = fold(event.target.value);
      for (const label of form.querySelectorAll('.link-option')) label.hidden = !fold(label.textContent).includes(term);
    } else draftDirty = true;
  }
});
root.addEventListener('click',async event => {
  const button = event.target.closest('button');
  const anchor = event.target.closest('a[href^="#"]');
  if (anchor && draftDirty && !confirm('Quitter la fiche et perdre les modifications non enregistrées ?')) {
    event.preventDefault();
    return;
  }
  if (anchor) draftDirty = false;
  if (!button) return;
  if (button.hasAttribute('data-menu')) {
    navigationOpen = !navigationOpen;
    root.querySelector('.sidebar').classList.toggle('is-open',navigationOpen);
    button.setAttribute('aria-expanded',String(navigationOpen));
  } else if (button.hasAttribute('data-demo')) {
    if (!configured) {
      if (!demoReady) demo();
      mode = 'demo';
      go('accueil');
    }
  } else if (button.hasAttribute('data-sign-out')) {
    if (draftDirty && !confirm('Fermer la session et perdre les modifications non enregistrées ?')) return;
    if (mode === 'private') logout();
    sessionEpoch++;
    mode = '';
    cards = [];
    query = '';
    filters = {};
    demoReady = false;
    needsReload = false;
    history.replaceState(null,'','#accueil');
    render();
  } else if (button.dataset.export) {
    if (needsReload) return setNotice('Recharge les fiches avant de les exporter.',true);
    const type = button.dataset.export;
    download('carnet-rex-' + dateLocal() + '.' + type,
      type === 'json' ? JSON.stringify(bundle(cards),null,2) : toCSV(cards),
      type === 'json' ? 'application/json' : 'text/csv;charset=utf-8');
    setNotice('Export préparé.');
  } else if (button.dataset.calendar) calendar(button.dataset.calendar);
  else if (button.hasAttribute('data-reload')) {
    const epoch = sessionEpoch;
    button.disabled = true;
    try {
      const fresh = await loadCards();
      if (epoch === sessionEpoch) { cards = fresh; needsReload = false; render(); }
    } catch (error) { setNotice(error.message,true); }
    finally { button.disabled = false; }
  }
});
window.addEventListener('beforeunload',event => {
  if (draftDirty) {
    event.preventDefault();
    event.returnValue = '';
  }
});
window.addEventListener('hashchange',() => {
  if (draftDirty && !confirm('Quitter la fiche et perdre les modifications non enregistrées ?')) {
    history.replaceState(null,'',lastHash);
    return;
  }
  const {page} = getRoute();
  navigationOpen = false;
  filters = {};
  if (page !== 'fiches') query = '';
  render();
  window.scrollTo(0,0);
  root.querySelector('#main')?.focus({preventScroll:true});
});
if (configured && user()) {
  root.innerHTML = '<main class="login" id="main"><p role="status">Ouverture du carnet…</p></main>';
  openPrivate().catch(error => {
    logout();
    loginPage(error.message);
  });
} else loginPage();
