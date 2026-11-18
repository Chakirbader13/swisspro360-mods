import { expect, test } from 'claude-code/testing'

const SESSIONS = {
  ccr: {
    data: [
      { id: 'session_a', title: 'SWISSPRO360 AI PLATFORM', status_bucket: 'SESSION_STATUS_BUCKET_BLOCKED', post_turn_summary: { needs_action: 'coller les trois blocs' } },
      { id: 'session_b', title: 'SwissPro360 SEO', status_bucket: 'SESSION_STATUS_BUCKET_WORKING', post_turn_summary: { recent_action: 'Guide publié' } },
      { id: 'session_c', title: 'Audit sécurité', status_bucket: 'SESSION_STATUS_BUCKET_COMPLETED', post_turn_summary: { recent_action: 'Rattrapage vérifié' } },
    ],
  },
}

const PANE = {
  plugin: 'tableau-sessions',
  component: 'Pane',
  requestId: 'tableau-sessions',
  props: { title: 'Sessions et agents', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('le panneau montre sessions et agents avec leur état', async ($, on) => {
  on('command.register', () => ({ value: { command: 'tableau' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__tableau-sessions__etat' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.every', () => ({ value: undefined }))
  on('mcp.call', () => ({ value: { content: [{ type: 'text', text: JSON.stringify(SESSIONS) }] } }))
  on('agent.list', () => ({
    value: [
      { id: 'a1', description: 'Recherche fichiers', type: 'Explore', status: 'running', kind: 'local_agent' },
      { id: 'a2', description: 'Résumé rapport', type: 'general-purpose', status: 'completed', kind: 'local_agent' },
    ],
  }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /AI PLATFORM/ }))?.text).toContain('[bloqué]')
    expect((await ui.find({ type: 'Text', text: /coller les trois blocs/ }))?.text).toContain('Attend')
    expect((await ui.find({ type: 'Text', text: /SwissPro360 SEO/ }))?.text).toContain('[en cours]')
    expect((await ui.find({ type: 'Text', text: /Audit sécurité/ }))?.text).toContain('[fini]')
    expect((await ui.find({ type: 'Text', text: /Recherche fichiers/ }))?.text).toContain('[en cours]')
    expect((await ui.find({ type: 'Text', text: /Résumé rapport/ }))?.text).toContain('[fini]')
    await ui.unmount()
  }
})
