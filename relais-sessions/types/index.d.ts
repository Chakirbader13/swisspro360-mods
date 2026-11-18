export type Envoi = { vers: string; versId: string; taille: number; a: string }

declare module 'claude-code' {
  interface PluginState {
    'relais-sessions': { envois: Shaped<Envoi[]> }
  }
}
