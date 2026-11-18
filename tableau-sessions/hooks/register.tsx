import { atom, read, update } from 'claude-code'
import type { AgentInfo, EngineInterface, Register } from 'claude-code'

import type { Ligne } from '../types'

const PANNEAU = 'tableau-sessions'
const SERVEUR = 'claude-code-remote'
const PERIODE_MS = 30_000
const NB_SESSIONS = 15

const lignes = atom({ plugin: 'tableau-sessions', key: 'lignes' } as const, [], { shape: 'lignes-1' })
const majA = atom({ plugin: 'tableau-sessions', key: 'majA' } as const, '', { shape: 'maj-1' })
const erreur = atom({ plugin: 'tableau-sessions', key: 'erreur' } as const, '', { shape: 'erreur-1' })

type SessionBrute = {
  id: string
  title?: string
  session_status?: string
  status_bucket?: string
  updated_at?: string
  task_summary?: string
  post_turn_summary?: { recent_action?: string; needs_action?: string; status_detail?: string }
}

function texteDe(r: { content?: unknown }): string {
  const blocs = Array.isArray(r.content) ? r.content : []
  return blocs
    .map(b => (b && typeof b === 'object' && 'text' in b ? String((b as { text: unknown }).text) : ''))
    .join('')
}

function jsonDe(texte: string): unknown {
  const debut = texte.indexOf('{')
  const fin = texte.lastIndexOf('}')
  if (debut < 0 || fin <= debut) throw new Error('réponse sans JSON')
  return JSON.parse(texte.slice(debut, fin + 1))
}

/** État lisible d'une session cloud, d'après le classement du service. */
export function etatSession(s: SessionBrute): Ligne['etat'] {
  switch (s.status_bucket) {
    case 'SESSION_STATUS_BUCKET_WORKING':
      return 'en cours'
    case 'SESSION_STATUS_BUCKET_BLOCKED':
      return 'bloqué'
    case 'SESSION_STATUS_BUCKET_FAILED':
      return 'échec'
    case 'SESSION_STATUS_BUCKET_COMPLETED':
    case 'SESSION_STATUS_BUCKET_REVIEW_READY':
      return 'fini'
  }
  return s.session_status === 'SESSION_STATUS_RUNNING' ? 'en cours' : 'fini'
}

export function etatAgent(a: Pick<AgentInfo, 'status'>): Ligne['etat'] {
  switch (a.status) {
    case 'pending':
    case 'running':
      return 'en cours'
    case 'waiting':
    case 'idle':
      return 'bloqué'
    case 'failed':
    case 'killed':
      return 'échec'
    default:
      return 'fini'
  }
}

export function ligneSession(s: SessionBrute): Ligne {
  const p = s.post_turn_summary ?? {}
  const etat = etatSession(s)
  const action =
    (etat === 'bloqué' && p.needs_action ? `Attend : ${p.needs_action}` : '') ||
    p.recent_action ||
    p.status_detail ||
    s.task_summary ||
    ''
  return {
    genre: 'session',
    id: s.id,
    titre: s.title ?? s.id,
    etat,
    action: action.replace(/\s+/g, ' ').trim(),
    maj: s.updated_at ?? '',
  }
}

export function ligneAgent(a: AgentInfo): Ligne {
  return {
    genre: 'agent',
    id: a.id,
    titre: a.description || a.name || a.type,
    etat: etatAgent(a),
    action: `${a.type}, ${a.status}`,
    maj: '',
  }
}

async function rafraichir($: EngineInterface): Promise<void> {
  const nouvelles: Ligne[] = []
  let probleme = ''
  try {
    const agents = await $.agent.list()
    nouvelles.push(...agents.map(ligneAgent))
  } catch (err) {
    probleme = `agents : ${err instanceof Error ? err.message : String(err)}`
  }
  try {
    const r = await $.mcp.call(SERVEUR, 'list_sessions', { mine: true, limit: NB_SESSIONS })
    if (r.isError) throw new Error(texteDe(r).slice(0, 200))
    const brut = jsonDe(texteDe(r)) as { ccr?: { data?: SessionBrute[] }; data?: SessionBrute[] }
    nouvelles.push(...(brut.ccr?.data ?? brut.data ?? []).map(ligneSession))
  } catch (err) {
    probleme = `${probleme ? `${probleme} ; ` : ''}sessions : ${err instanceof Error ? err.message : String(err)}`
  }
  await update($, lignes, () => nouvelles)
  await update($, erreur, () => probleme)
  await update($, majA, () => new Date().toISOString())
}

function enTexte(liste: Ligne[], maj: string, probleme: string): string {
  const parGenre = (g: Ligne['genre']) => liste.filter(l => l.genre === g)
  const ecrire = (l: Ligne) => `- [${l.etat}] ${l.titre}${l.action ? ` : ${l.action}` : ''}`
  return [
    `Mis à jour : ${maj ? maj.slice(11, 19) + ' UTC' : 'jamais'}${probleme ? ` (problème : ${probleme})` : ''}`,
    'Agents de cette session :',
    ...(parGenre('agent').length ? parGenre('agent').map(ecrire) : ['- aucun']),
    'Sessions :',
    ...(parGenre('session').length ? parGenre('session').map(ecrire) : ['- aucune']),
  ].join('\n')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'tableau',
      description: 'Ouvre le panneau des sessions et agents en cours',
    })
    await $.tool.register({
      name: 'etat',
      description:
        "Renvoie ce qu'affiche le panneau « Sessions et agents » : chaque session et agent avec son état (en cours, bloqué, fini, échec) et sa dernière action.",
    })
    void $.ui.open({ id: PANNEAU, title: 'Sessions et agents' })
    await rafraichir($)
    $.clock.every(PERIODE_MS, () => {
      void rafraichir($)
    })
    return next(e)
  })

  // Un agent qui démarre ou finit apparaît sans attendre le prochain tour d'horloge.
  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    void rafraichir($)
    return r
  })
  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    void rafraichir($)
    return r
  })

  on('command.run', { command: 'tableau' }, async $ => {
    await rafraichir($)
    await $.ui.open({ id: PANNEAU, title: 'Sessions et agents' })
    return { text: 'Panneau « Sessions et agents » ouvert.' }
  })

  on('tool.run', { tool: 'mcp__tableau-sessions__etat' }, async $ => {
    await rafraichir($)
    return { result: enTexte(await read($, lignes), await read($, majA), await read($, erreur)) }
  })

  on('ui.render', { component: 'Pane', requestId: PANNEAU }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const liste = await read($, lignes)
    const maj = await read($, majA)
    const probleme = await read($, erreur)
    const agents = liste.filter(l => l.genre === 'agent')
    const sessions = liste.filter(l => l.genre === 'session')
    const ligne = (l: Ligne) => (
      <Box flexDirection="column" marginBottom={1}>
        <Text bold={l.etat === 'en cours' || l.etat === 'bloqué'} dimColor={l.etat === 'fini'}>
          [{l.etat}] {l.titre}
        </Text>
        {l.action ? <Text dimColor>{l.action.slice(0, 160)}</Text> : null}
      </Box>
    )
    return (
      <Box flexDirection="column">
        <Text dimColor>
          Mis à jour {maj ? maj.slice(11, 19) : '…'} UTC, toutes les 30 s
        </Text>
        {probleme ? <Text>Problème : {probleme}</Text> : null}
        <Text bold>Agents de cette session</Text>
        {agents.length === 0 ? <Text dimColor>Aucun agent.</Text> : agents.map(ligne)}
        <Text bold>Sessions</Text>
        {sessions.length === 0 ? <Text dimColor>Aucune session.</Text> : sessions.map(ligne)}
      </Box>
    )
  })
}
