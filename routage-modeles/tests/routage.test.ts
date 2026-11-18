import { expect, test } from 'claude-code/testing'
import { classer } from '../hooks/register'

test('les tâches simples partent sur haiku, le reste garde le modèle principal', async () => {
  expect(classer('Cherche les fichiers SQL', 'Trouve où est définie la RPC public_team', 'general-purpose').modele).toBe('haiku')
  expect(classer('Résumé du rapport', 'Fais un résumé de ce document en 5 lignes', 'general-purpose').modele).toBe('haiku')
  expect(classer('Renommer des fichiers', 'Renomme les captures en apercu-1.png, apercu-2.png', 'general-purpose').modele).toBe('haiku')
  expect(classer('Vérification rapide', 'Vérifie que le fichier existe et compte les lignes', 'general-purpose').modele).toBe('haiku')
  expect(classer('Exploration', 'Where is the router defined?', 'Explore').modele).toBe('haiku')
  expect(classer('Implémente le simulateur', 'Implémente le simulateur de rendement net et écris les tests', 'general-purpose').modele).toBeUndefined()
  expect(classer('Cherche puis refactor', 'Cherche le module puis refactor complet', 'general-purpose').modele).toBeUndefined()
  expect(classer('Cherche', 'Cherche X', 'general-purpose', 'opus').modele).toBeUndefined()
  expect(classer('Analyse du marché', 'Analyse le positionnement des concurrents', 'general-purpose').modele).toBeUndefined()
})
