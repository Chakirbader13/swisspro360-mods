import { expect, test } from 'claude-code/testing'

const texte = (o: unknown) => ({ value: { content: [{ type: 'text', text: JSON.stringify(o) }] } })

// Page 1 : sessions récentes, sans la cible. Page 2 : une session plus ancienne, la cible.
const PAGE_1 = {
  ccr: {
    data: Array.from({ length: 100 }, (_, i) => ({ id: `session_r${i}`, title: `Session récente ${i}` })),
    has_more: true,
    last_id: 'session_r99',
  },
}
const PAGE_2 = {
  ccr: {
    data: [
      { id: 'session_old', title: 'SWISSPRO360 AI PLATFORM' },
      { id: 'session_autre', title: 'Audit sécurité' },
    ],
    has_more: false,
    last_id: 'session_autre',
  },
}

test('trouve une session ancienne en parcourant plusieurs pages', async ($, on) => {
  const envois: Record<string, unknown>[] = []
  const pages: (string | undefined)[] = []
  on('command.register', () => ({ value: { command: 'envoyer' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__relais-sessions__envoyer' } }))
  on('clock.now', () => ({ value: Date.UTC(2026, 11, 7) }))
  on('ui.toast', () => ({ value: undefined }))
  on('mcp.call', (_, e) => {
    if (e.tool === 'get_session') return texte({ ccr: { id: 'session_moi', title: 'Marketing' } })
    if (e.tool === 'list_sessions') {
      const apres = e.args.after_id as string | undefined
      pages.push(apres)
      return texte(apres ? PAGE_2 : PAGE_1)
    }
    if (e.tool === 'send_message') {
      envois.push(e.args)
      return texte({ status: 'delivered' })
    }
    return texte({})
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const { text } = await $.command.run({ command: 'envoyer', args: 'AI PLATFORM :: bonjour' })
  expect(text).toContain('SWISSPRO360 AI PLATFORM')
  expect(pages).toEqual([undefined, 'session_r99'])
  expect(envois.length).toBe(1)
  expect(envois[0]?.session_id).toBe('session_old')
})

test('un identifiant session_ part sans parcourir l\'historique', async ($, on) => {
  let listes = 0
  const envois: Record<string, unknown>[] = []
  on('command.register', () => ({ value: { command: 'envoyer' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__relais-sessions__envoyer' } }))
  on('clock.now', () => ({ value: Date.UTC(2026, 11, 7) }))
  on('ui.toast', () => ({ value: undefined }))
  on('mcp.call', (_, e) => {
    if (e.tool === 'get_session') return texte({ ccr: { id: 'session_moi', title: 'Marketing' } })
    if (e.tool === 'list_sessions') {
      listes++
      return texte(PAGE_1)
    }
    if (e.tool === 'send_message') envois.push(e.args)
    return texte({ status: 'delivered' })
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  await $.command.run({ command: 'envoyer', args: 'session_xyz :: bonjour' })
  expect(listes).toBe(0)
  expect(envois[0]?.session_id).toBe('session_xyz')
})
