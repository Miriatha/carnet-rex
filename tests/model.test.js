import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dateLocal, emptyData, normalize, bundle, validateCards, mergeCards, toCSV, fromCSV, current, search, reuse
} from '../docs/model.js';

const one = '00000000-0000-4000-8000-000000000001';
const two = '00000000-0000-4000-8000-000000000002';
const at = '2026-12-03T08:12:34.567Z';
const make = (id, data, last) => {
  const versions = [{version:1,at,data:normalize(emptyData({date:'2026-12-03',...data}))}];
  if (last) versions.push({version:2,at,data:normalize({...versions[0].data,...last})});
  return {id,versions};
};
const cards = [
  make(one,{title:'=Écart « test »',domain:'Qualité',tags:['essai','réseau'],
    context:'Une ligne; puis\n"une autre", et des guillemets.',links:[two]}, {title:'Version corrigée'}),
  make(two,{title:'Leçon de validation',project:'Roman illustré',domain:'Qualité',tags:['essai'],solution:"'=texte"})
];

test('JSON et CSV conservent les liens, l’ordre des versions, les accents et les caractères de tableur',() => {
  assert.deepEqual(validateCards(JSON.parse(JSON.stringify(bundle(cards)))),cards);
  assert.deepEqual(fromCSV(toCSV(cards)),cards);
  assert.match(toCSV(cards),/"'=Écart/);
  assert.deepEqual(fromCSV(toCSV([])),[]);
});
test('un import ajoute les versions manquantes et refuse un conflit ou un lien orphelin',() => {
  const base = [{...cards[0],versions:cards[0].versions.slice(0,1)},cards[1]];
  assert.deepEqual(mergeCards(base,cards),cards);
  assert.deepEqual(mergeCards(cards,base),cards);
  assert.throws(() => mergeCards(base,[make(one,{title:'Autre historique'})]),/divergent/);
  assert.throws(() => mergeCards([],cards.slice(0,1)),/absente/);
});
test('les preuves, les choix validés et les dates sont contrôlés',() => {
  assert.throws(() => normalize(emptyData({title:'Essai',nature:'fait'})),/preuve/);
  assert.throws(() => normalize(emptyData({title:'Essai',nature:'validation'})),/Décision/);
  assert.throws(() => normalize(emptyData({title:'Essai',date:'2026-02-29'})),/Date/);
  assert.equal(dateLocal(new Date('2026-12-03T23:15:00Z')),'2026-12-04');
});
test('la recherche combine texte sans accent, projet, preuve, statut et période',() => {
  const list = current(cards);
  assert.equal(search(list,'version corrigee',{project:'Famijote',proof:'aucune',status:'actif',from:'2026-12-03',to:'2026-12-03'}).length,1);
  assert.equal(search(list,'version corrigee',{project:'Roman illustré'}).length,0);
  assert.equal(search(list,'',{from:'2026-12-04'}).length,0);
});
test('la matrice donne les raisons et exclut le projet cible',() => {
  const result = reuse(current(cards),'Famijote','');
  assert.equal(result.length,1);
  assert.equal(result[0].id,two);
  assert.ok(result[0].reasons.some(reason => reason.label === 'Lien existant'));
  assert.equal(reuse(current(cards),'Projet nouveau','qualite')[0].id,one);
});
