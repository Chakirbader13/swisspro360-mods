export type Routage = {
  a: string
  description: string
  type: string
  genre: 'recherche' | 'résumé' | 'renommage' | 'vérification' | 'complexe' | 'autre'
  modele: string
  surPetit: boolean
  raison: string
}

declare module 'claude-code' {
  interface PluginState {
    'routage-modeles': { journal: Shaped<Routage[]> }
  }
}
