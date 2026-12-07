import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Envoi } from '../types'

// Le serveur MCP des sessions Claude Code Remote, tel que /mcp le liste.
const SERVEUR = 'claude-code-remote'
const LIMITE_FICHIER = 60_000

const envois = atom({ plugin: 'relais-sessions', key: 'envois' } as const, [], {
  shape: 'envois-1',
})

type Session = { id: string; title?: string; status_bucket?: string }

/** Le texte d'un résultat MCP, blocs `text` mis bout à bout. */
function texteDe(r: { content?: unknown; isError?: boolean }): string {
  const blocs = Array.isArray(r.content) ? r.content : []
  return blocs
    .map(b => (b && typeof b === 'object' && 'text' in b ? String((b as { text: unknown }).text) : ''))
    .join('')
}

/** Le premier objet JSON contenu dans un texte (les réponses peuvent être enveloppées). */
function jsonDe(texte: string): unknown {
  const debut = texte.indexOf('{')
  const fin = texte.lastIndexOf('}')
  if (debut < 0 || fin <= debut) throw new Error('réponse sans JSON')
  return JSON.parse(texte.slice(debut, fin + 1))
}

async function appeler($: EngineInterface, outil: string, args: Record<string, unknown>) {
  const r = await $.mcp.call(SERVEUR, outil, args)
  const texte = texteDe(r)
  if (r.isError) throw new Error(`${outil} : ${texte.slice(0, 300)}`)
  return texte
}

async function maSession($: EngineInterface): Promise<Session> {
  const brut = jsonDe(await appeler($, 'get_session', {})) as { ccr?: Session } & Session
  const s = brut.ccr ?? brut
  return { id: s.id, title: s.title }
}

type Page = { data?: Session[]; has_more?: boolean; last_id?: string }

/** Nombre maximal de pages de 100 sessions parcourues, soit les 2 000 dernières sessions. */
const PAGES_MAX = 20

/**
 * Parcourt les sessions du propriétaire page par page, des plus récentes aux plus anciennes.
 * S'arrête dès qu'un titre correspond exactement au nom cherché, ou à la fin de l'historique.
 * Un titre seulement « contenu » oblige à tout parcourir, pour détecter les doublons.
 */
async function mesSessions($: EngineInterface, nom: string): Promise<Session[]> {
  const bas = nom.trim().toLowerCase()
  const toutes: Session[] = []
  let apres: string | undefined
  for (let i = 0; i < PAGES_MAX; i++) {
    const args: Record<string, unknown> = { mine: true, limit: 100 }
    if (apres) args.after_id = apres
    const brut = jsonDe(await appeler($, 'list_sessions', args)) as { ccr?: Page } & Page
    const page = brut.ccr ?? brut
    toutes.push(...(page.data ?? []))
    if (toutes.some(s => (s.title ?? '').toLowerCase() === bas)) break
    if (!page.has_more || !page.last_id) break
    apres = page.last_id
  }
  return toutes
}

/** Trouve la session visée : identifiant exact, titre exact, puis titre qui contient le nom. */
function trouver(liste: Session[], nom: string, moi: string): Session {
  const cible = nom.trim()
  if (cible.startsWith('session_')) {
    const s = liste.find(x => x.id === cible)
    if (s) return s
    return { id: cible }
  }
  const bas = cible.toLowerCase()
  const autres = liste.filter(x => x.id !== moi)
  const exacts = autres.filter(x => (x.title ?? '').toLowerCase() === bas)
  if (exacts.length === 1 && exacts[0]) return exacts[0]
  const proches = autres.filter(x => (x.title ?? '').toLowerCase().includes(bas))
  if (proches.length === 1 && proches[0]) return proches[0]
  if (proches.length === 0) throw new Error(`aucune session ne s'appelle « ${cible} ».`)
  throw new Error(
    `plusieurs sessions correspondent à « ${cible} » : ${proches
      .slice(0, 6)
      .map(x => `« ${x.title} »`)
      .join(', ')}. Précise le titre ou donne l'identifiant session_…`,
  )
}

async function envoyer(
  $: EngineInterface,
  nom: string,
  contenu: string,
  fichier?: string,
): Promise<string> {
  let corps = contenu.trim()
  if (fichier) {
    const texte = await $.fs.read(fichier)
    const extrait = texte.length > LIMITE_FICHIER ? `${texte.slice(0, LIMITE_FICHIER)}\n[… tronqué]` : texte
    corps = `${corps ? `${corps}\n\n` : ''}Fichier « ${fichier} » :\n\n${extrait}`
  }
  if (!corps) throw new Error('rien à envoyer : donne un texte ou un fichier.')

  const moi = await maSession($)
  // Un identifiant session_… se passe de la recherche dans l'historique.
  const liste = nom.trim().startsWith('session_') ? [] : await mesSessions($, nom)
  const cible = trouver(liste, nom, moi.id)
  const message = [
    `Message de la session « ${moi.title ?? moi.id} » (${moi.id}), envoyé à la demande de son propriétaire.`,
    `Pour répondre ou envoyer tes mises à jour, appelle send_message avec session_id ${moi.id}.`,
    '',
    corps,
  ].join('\n')
  await appeler($, 'send_message', { session_id: cible.id, message, priority: 'later' })

  const envoi: Envoi = {
    vers: cible.title ?? cible.id,
    versId: cible.id,
    taille: message.length,
    a: new Date(await $.clock.now()).toISOString(),
  }
  await update($, envois, liste => [...liste, envoi].slice(-50))
  $.ui.toast(`Envoyé à « ${envoi.vers} »`)
  return `Envoyé à « ${envoi.vers} » (${cible.id}), ${message.length} caractères. Ses réponses arriveront dans cette session.`
}

/** `/envoyer <session> :: <texte>` ou `/envoyer <session> :: @chemin/du/fichier`. */
function lireArguments(args: string): { nom: string; contenu: string; fichier?: string } {
  const i = args.indexOf('::')
  if (i < 0) throw new Error('écris /envoyer <nom de la session> :: <texte ou @fichier>')
  const nom = args.slice(0, i).trim()
  const reste = args.slice(i + 2).trim()
  if (reste.startsWith('@')) {
    const [chemin, ...mots] = reste.slice(1).split(/\s+/)
    return { nom, contenu: mots.join(' '), fichier: chemin }
  }
  return { nom, contenu: reste }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'envoyer',
      description: 'Envoie un texte ou un fichier à une autre session : /envoyer <session> :: <texte ou @fichier>',
    })
    await $.command.register({
      name: 'envois',
      description: 'Liste les derniers envois vers d\'autres sessions',
    })
    await $.tool.register({
      name: 'envoyer',
      description:
        "Envoie le résultat d'une étape (texte, plan, script, ou un fichier du disque) à une autre session Claude Code du même propriétaire, désignée par son titre ou son identifiant session_…. La session destinataire reçoit le message avec l'adresse de retour de cette session pour y renvoyer ses mises à jour. À utiliser quand le propriétaire demande de transmettre un résultat à une autre session.",
      inputSchema: {
        type: 'object',
        properties: {
          session: { type: 'string', description: 'Titre (ou partie unique du titre) ou identifiant session_… de la session destinataire' },
          contenu: { type: 'string', description: 'Le texte à transmettre' },
          fichier: { type: 'string', description: 'Chemin d\'un fichier à joindre (facultatif)' },
        },
        required: ['session'],
      },
    })
    return next(e)
  })

  on('command.run', { command: 'envoyer' }, async ($, e) => {
    try {
      const { nom, contenu, fichier } = lireArguments(e.args)
      return { text: await envoyer($, nom, contenu, fichier) }
    } catch (err) {
      return { text: `Non envoyé : ${err instanceof Error ? err.message : String(err)}` }
    }
  })

  on('command.run', { command: 'envois' }, async $ => {
    const liste = await read($, envois)
    if (liste.length === 0) return { text: 'Aucun envoi depuis cette session.' }
    return {
      text: liste
        .slice(-15)
        .map(x => `${x.a.slice(0, 16).replace('T', ' ')}  →  ${x.vers}  (${x.taille} caractères)`)
        .join('\n'),
    }
  })

  on('tool.run', { tool: 'mcp__relais-sessions__envoyer' }, async ($, e) => {
    const input = e as unknown as { session?: string; contenu?: string; fichier?: string }
    try {
      return { result: await envoyer($, String(input.session ?? ''), String(input.contenu ?? ''), input.fichier) }
    } catch (err) {
      return { result: `Non envoyé : ${err instanceof Error ? err.message : String(err)}`, isError: true }
    }
  })
}
