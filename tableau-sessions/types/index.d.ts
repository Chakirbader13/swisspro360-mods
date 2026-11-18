export type Ligne = {
  genre: 'session' | 'agent'
  id: string
  titre: string
  etat: 'en cours' | 'bloqué' | 'fini' | 'échec'
  action: string
  maj: string
}

declare module 'claude-code' {
  interface PluginState {
    'tableau-sessions': {
      lignes: Shaped<Ligne[]>
      majA: Shaped<string>
      erreur: Shaped<string>
    }
  }
}
