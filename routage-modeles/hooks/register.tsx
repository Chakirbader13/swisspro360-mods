import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Routage } from '../types'

const journal = atom({ plugin: 'routage-modeles', key: 'journal' } as const, [], { shape: 'journal-1' })

const PETIT = 'haiku'

// Tâches simples : chercher dans les fichiers, résumer, renommer, vérifier vite.
const SIMPLE: { genre: Routage['genre']; motif: RegExp }[] = [
  { genre: 'recherche', motif: /(?<!\p{L})(cherche[rz]?|recherche[rz]?|trouve[rz]?|localise[rz]?|grep|liste[rz]? les|o[uù] (est|sont)|search|find|locate|look up)(?!\p{L})/iu },
  { genre: 'résumé', motif: /(?<!\p{L})(r[ée]sum[eé]s?|r[ée]sumer|synth[eè]se courte|summari[sz]e|summary|tl;?dr)(?!\p{L})/iu },
  { genre: 'renommage', motif: /(?<!\p{L})(renomme[rz]?|renommage|rename)(?!\p{L})/iu },
  { genre: 'vérification', motif: /(?<!\p{L})(v[ée]rifie[rz]?|v[ée]rification|contr[oô]le[rz]? (rapide|vite)|check|verify|compte[rz]? les)(?!\p{L})/iu },
]

// Ce qui garde le gros modèle même si un mot simple apparaît.
const LOURD = /(?<!\p{L})(impl[ée]mente[rz]?|code[rz]? |refactor|architecture|con[cç]ois|conception|corrige[rz]? (le|un|ce) bug|d[ée]bogue|debug|migration|plan d'|r[ée]fl[ée]chi|analyse approfondie|audit complet|write (the )?code|implement|design)(?!\p{L})/iu

/** Décide le modèle d'une sous-tâche ; `undefined` laisse le choix habituel. */
export function classer(
  description: string,
  prompt: string,
  type: string,
  modeleDemande?: string,
): { modele?: string; genre: Routage['genre']; raison: string } {
  if (modeleDemande) return { modele: undefined, genre: 'autre', raison: `modèle déjà choisi (${modeleDemande})` }
  if (type === 'fork') return { modele: undefined, genre: 'autre', raison: 'une copie garde toujours le modèle parent' }
  const texte = `${description}\n${prompt.slice(0, 600)}`
  if (LOURD.test(texte)) return { modele: undefined, genre: 'complexe', raison: 'réflexion ou code important' }
  if (type === 'Explore') return { modele: PETIT, genre: 'recherche', raison: 'agent Explore (recherche dans les fichiers)' }
  for (const { genre, motif } of SIMPLE) {
    const m = texte.match(motif)
    if (m) return { modele: PETIT, genre, raison: `tâche simple (« ${m[0]} »)` }
  }
  return { modele: undefined, genre: 'complexe', raison: 'aucun signe de tâche simple' }
}

function tableau(liste: Routage[]): string {
  if (liste.length === 0) return 'Aucune sous-tâche lancée depuis le début de cette session.'
  const lignes = liste
    .slice(-30)
    .map(r => `${r.a.slice(11, 16)}  ${r.modele.padEnd(22)}  ${r.genre.padEnd(13)}  ${r.description}  (${r.raison})`)
  const petit = liste.filter(r => r.surPetit).length
  return [
    `${liste.length} sous-tâches : ${petit} sur ${PETIT}, ${liste.length - petit} sur le modèle principal.`,
    'heure  modèle                  type           tâche',
    ...lignes,
  ].join('\n')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'routage',
      description: 'Montre quelles sous-tâches sont parties sur quel modèle',
    })
    await $.tool.register({
      name: 'journal',
      description:
        "Renvoie le journal du routage des sous-tâches : pour chaque agent lancé dans cette session, le modèle utilisé (Haiku pour les recherches, résumés, renommages et vérifications rapides ; le modèle principal sinon) et la raison.",
    })
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    const choix = classer(e.description, e.prompt, e.subagentType, e.model)
    const r = await next(choix.modele ? { ...e, model: choix.modele } : e)
    const modele = 'deny' in r && r.deny ? 'refusé' : ('model' in r && r.model) || choix.modele || e.parentModel
    const ligne: Routage = {
      a: new Date(await $.clock.now()).toISOString(),
      description: e.description.slice(0, 80),
      type: e.subagentType,
      genre: choix.genre,
      modele: String(modele),
      surPetit: choix.modele === PETIT,
      raison: choix.raison,
    }
    await update($, journal, liste => [...liste, ligne].slice(-200))
    $.ui.status(`Dernière sous-tâche : ${ligne.modele}`)
    return r
  })

  on('command.run', { command: 'routage' }, async $ => ({ text: tableau(await read($, journal)) }))

  on('tool.run', { tool: 'mcp__routage-modeles__journal' }, async $ => ({
    result: tableau(await read($, journal)),
  }))
}
