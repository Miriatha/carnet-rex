export const projects = [
  'Famijote', 'Roman illustré', 'Évolution professionnelle', 'Anglais oral',
  'Course à pied', 'Achats', 'Autres projets'
];
export const types = {
  experience: 'Expérience', decision: 'Décision', erreur: 'Erreur', solution: 'Solution',
  methode: 'Méthode', source: 'Source', rex: 'Retour d’expérience'
};
export const natures = {
  fait: 'Fait vérifié', observation: 'Observation personnelle', interpretation: 'Interprétation',
  hypothese: 'Hypothèse', validation: 'Décision validée'
};
export const proofs = { aucune: 'Aucune preuve', interne: 'Trace ou essai direct', documentee: 'Source documentée', recoupee: 'Preuves recoupées' };
export const confidence = { faible: 'Faible', moyenne: 'Moyenne', forte: 'Forte' };
export const statuses = { actif: 'Actif', verifier: 'À vérifier', approfondir: 'À approfondir', archive: 'Archivé' };
export const fields = {
  title: 'Titre', project: 'Projet', date: 'Date de l’expérience', type: 'Type', nature: 'Nature',
  status: 'Statut', proof: 'Niveau de preuve', confidence: 'Niveau de confiance',
  domain: 'Domaine', task: 'Tâche', skill: 'Compétence', context: 'Contexte',
  problem: 'Problème ou objectif', solution: 'Solution retenue', alternatives: 'Alternatives écartées',
  sources: 'Preuves ou sources', limits: 'Limites', consequences: 'Conséquences',
  examples: 'Exemples d’application', tags: 'Tags', links: 'Fiches liées',
  review: 'Date de révision', action: 'Prochaine action', actionDate: 'Échéance de l’action',
  change: 'Motif de la version'
};
export const vocabularies = { type: types, nature: natures, status: statuses, proof: proofs, confidence };
export const groups = [
  ['Classement', ['type','nature','status','proof','confidence','domain','task','skill','tags']],
  ['Contenu', ['context','problem','solution','alternatives','sources','limits','consequences','examples']],
  ['Suivi', ['action','actionDate','review']]
];
export const hints = {
  experience: {context:'Dans quelle situation ? Quel était ton rôle ?',solution:'Qu’as-tu essayé et qu’as-tu constaté ?'},
  decision: {problem:'Quel choix fallait-il trancher ?',solution:'Quelle option a été retenue et pour quelle raison ?',alternatives:'Quelles options as-tu comparées ?'},
  erreur: {problem:'Quel écart as-tu observé ?',solution:'Comment éviter qu’il se reproduise ?',consequences:'Quels effets as-tu constatés ?'},
  solution: {problem:'Quel problème la solution résout-elle ?',solution:'Décris les étapes et les prérequis.'},
  methode: {solution:'Note les étapes reproductibles.',examples:'Dans quel autre contexte peut-on appliquer cette méthode ?'},
  source: {sources:'Ajoute une référence, une URL et la date de consultation.'},
  rex: {context:'Que s’est-il passé ?',solution:'Qu’est-ce qui a fonctionné ?',limits:'Qu’est-ce qui reste incertain ?'}
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const fold = value => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
export const dateLocal = (now = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/Paris' }).format(now);
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export const dateText = value => !value ? '—' :
  new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',timeZone:'Europe/Paris'}).format(new Date(value.length === 10 ? value + 'T12:00:00Z' : value));
export const split = value => [...new Set(String(value ?? '').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean))];
export const optionsOf = (entries, key) => [...new Set(entries.map(x => x.data[key]).filter(Boolean))].sort((a,b) => a.localeCompare(b,'fr'));
export function emptyData(overrides = {}) {
  const values = Object.fromEntries(Object.keys(fields).map(key => [key, '']));
  return { ...values, project: projects[0], type:'rex', nature:'observation', status:'actif',
    proof:'aucune', confidence:'moyenne', date:dateLocal(), tags:[], links:[], ...overrides };
}
export function normalize(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Une fiche est illisible.');
  const result = {};
  for (const key of Object.keys(fields)) {
    if (key === 'tags' || key === 'links') {
      if (!Array.isArray(data[key]) || data[key].length > 100 ||
          data[key].some(item => typeof item !== 'string' || (key === 'links' ? !uuid.test(item) : !item.trim() || item.length > 100))) {
        throw Error('Tags ou liens de fiche invalides.');
      }
      result[key] = [...new Set(data[key].map(item => item.trim()))];
      continue;
    }
    const value = data[key] ?? '';
    const max = ['title','project','domain','task','skill'].includes(key) ? 160 : 10000;
    if (typeof value !== 'string' || value.length > max) throw Error(`Champ invalide ou trop long · ${fields[key]}.`);
    result[key] = value.trim();
    if (vocabularies[key] && !Object.hasOwn(vocabularies[key], result[key])) throw Error(`Valeur à vérifier · ${fields[key]}.`);
    if (['date','review','actionDate'].includes(key) && result[key] && !validDate(result[key])) throw Error(`Date invalide · ${fields[key]}.`);
  }
  if (!result.title || !result.project || !result.date) throw Error('Renseigne le titre, le projet et la date.');
  if (result.nature === 'fait' && (result.proof === 'aucune' || !result.sources)) throw Error('Un fait vérifié exige une preuve et sa référence.');
  if (result.nature === 'validation' && (result.type !== 'decision' || !result.solution)) throw Error('Une décision validée exige le type Décision et une solution retenue.');
  return result;
}
export function bundle(cards) {
  return { format:'carnet-rex', schema:1, exportedAt:new Date().toISOString(), cards };
}
export function validateCards(payload) {
  if (!payload || payload.format !== 'carnet-rex' || payload.schema !== 1 || !Array.isArray(payload.cards) || payload.cards.length > 5000) {
    throw Error('Format d’export Carnet REX non reconnu.');
  }
  const ids = new Set();
  return payload.cards.map(card => {
    if (!card || !uuid.test(card.id) || ids.has(card.id) || !Array.isArray(card.versions) ||
        !card.versions.length || card.versions.length > 500) throw Error('Identifiant, doublon ou historique invalide.');
    ids.add(card.id);
    return { id:card.id, versions:card.versions.map((row,index) => {
      if (!row || row.version !== index + 1 || typeof row.at !== 'string' ||
          !/^\d{4}-\d{2}-\d{2}T/.test(row.at) || !Number.isFinite(Date.parse(row.at))) throw Error('Versions ou dates d’historique invalides.');
      const data = normalize(row.data);
      if (data.links.includes(card.id)) throw Error('Une fiche ne peut pas se lier à elle-même.');
      return { version:index + 1, at:new Date(row.at).toISOString(), data };
    }) };
  });
}
export function mergeCards(existing, incoming) {
  const merged = new Map(existing.map(card => [card.id, card]));
  for (const card of incoming) {
    const current = merged.get(card.id);
    if (current) {
      const shared = Math.min(current.versions.length, card.versions.length);
      for (let i = 0; i < shared; i++) {
        const a = current.versions[i], b = card.versions[i];
        if (Date.parse(a.at) !== Date.parse(b.at) || JSON.stringify(normalize(a.data)) !== JSON.stringify(normalize(b.data))) {
          throw Error(`Historique divergent · ${card.versions.at(-1).data.title}. Import annulé.`);
        }
      }
    }
    if (!current || current.versions.length < card.versions.length) merged.set(card.id,card);
  }
  for (const card of merged.values()) {
    for (const version of card.versions) {
      if (version.data.links.some(id => !merged.has(id))) throw Error('L’export référence une fiche absente du fichier et de la base.');
    }
  }
  return [...merged.values()];
}
const csvFields = ['id','version','at',...Object.keys(fields)];
export function toCSV(cards) {
  const rows = cards.flatMap(card => card.versions.map(row => ({id:card.id,...row,...row.data})));
  const safe = value => {
    const s = String(Array.isArray(value) ? JSON.stringify(value) : value ?? '');
    const escaped = /^[\s]*[=+\-@\t\r\n]/.test(s) || s.startsWith("'") ? "'" + s : s;
    return '"' + escaped.replaceAll('"','""') + '"';
  };
  return '\uFEFF' + [csvFields.join(';'),...rows.map(row => csvFields.map(key => safe(row[key])).join(';'))].join('\r\n');
}
function csvRows(csv) {
  const source = csv.replace(/^\uFEFF/,'').trimEnd();
  const delimiter = source.split(/\r?\n/,1)[0].includes(';') ? ';' : ',';
  const rows = []; let row = []; let cell = ''; let quoted = false; let closed = false;
  function pushCell() { row.push(cell); cell = ''; closed = false; }
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else cell += char;
    } else if (char === delimiter) pushCell();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      pushCell(); rows.push(row); row = [];
    } else if (char === '"' && !cell && !closed) quoted = true;
    else if (closed || char === '"') throw Error('CSV mal formé.');
    else cell += char;
  }
  if (quoted) throw Error('CSV mal formé.');
  pushCell(); rows.push(row);
  return rows;
}
export function fromCSV(csv) {
  const [header,...rows] = csvRows(csv);
  if (header.length !== csvFields.length || new Set(header).size !== csvFields.length || csvFields.some(key => !header.includes(key))) {
    throw Error('Le CSV doit contenir les colonnes d’un export Carnet REX.');
  }
  const cards = new Map();
  for (const cells of rows) {
    if (cells.length !== header.length) throw Error('Une ligne du CSV est incomplète.');
    const row = Object.fromEntries(header.map((key,i) => [key,cells[i].replace(/^'(?='|[\s]*[=+\-@\t\r\n])/,'')]));
    const { id, version, at, ...data } = row;
    data.tags = JSON.parse(data.tags);
    data.links = JSON.parse(data.links);
    if (!cards.has(id)) cards.set(id,{ id, versions:[] });
    cards.get(id).versions.push({ version:Number(version), at, data });
  }
  for (const card of cards.values()) card.versions.sort((a,b) => a.version - b.version);
  return validateCards(bundle([...cards.values()]));
}
export function current(cards) {
  return cards.map(card => ({ id:card.id, ...card.versions.at(-1) }));
}
export function search(entries, query, filters) {
  const needles = fold(query).trim().split(/\s+/).filter(Boolean);
  return entries.filter(({data, at}) => {
    if (Object.entries(filters).some(([key,value]) => value && key !== 'from' && key !== 'to' && data[key] !== value)) return false;
    const date = data.date || at.slice(0,10);
    if (filters.from && date < filters.from || filters.to && date > filters.to) return false;
    if (!needles.length) return true;
    const haystack = fold(Object.entries(data).flatMap(([key,value]) => key === 'links' ? [] : [vocabularies[key]?.[value] ?? value]).join(' '));
    return needles.every(word => haystack.includes(word));
  }).sort((a,b) => Date.parse(b.at) - Date.parse(a.at));
}
export function reuse(entries, target, query) {
  const targetEntries = entries.filter(row => row.data.project === target && row.data.status !== 'archive');
  const words = [...new Set(fold(query).match(/[a-z0-9]{3,}/g) ?? [])];
  const similar = (key, value) => value && targetEntries.some(row => fold(row.data[key]) === fold(value));
  const tagSet = new Set(targetEntries.flatMap(row => row.data.tags.map(fold)));
  const weights = { domain:3, skill:3, task:2 };
  return entries.filter(row => row.data.project !== target && row.data.status !== 'archive').flatMap(row => {
    const {data} = row;
    const reasons = Object.entries(weights).filter(([key]) => similar(key, data[key]))
      .map(([key,points]) => ({label:`${fields[key]} · ${data[key]}`,points}));
    const tags = data.tags.filter(tag => tagSet.has(fold(tag)));
    if (tags.length) reasons.push({label:'Tags · ' + tags.join(', '),points:Math.min(4, tags.length * 2)});
    const haystack = fold([data.problem,data.title,data.solution,data.examples,data.skill,data.domain,data.tags.join(' ')].join(' '));
    const matches = words.filter(word => haystack.includes(word));
    if (matches.length) reasons.push({label:'Mots-clés · ' + matches.join(', '),points:matches.length * 2});
    const linked = targetEntries.some(other => other.data.links.includes(row.id) || data.links.includes(other.id));
    if (linked) reasons.push({label:'Lien existant',points:4});
    if (words.length && !matches.length || !reasons.length) return [];
    return [{ ...row, reasons, score:reasons.reduce((total,reason) => total + reason.points,0) }];
  }).sort((a,b) => b.score - a.score || Date.parse(b.at) - Date.parse(a.at));
}
