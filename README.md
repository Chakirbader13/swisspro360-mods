# Mods Claude Code SwissPro360

Trois mods pour Claude Code, à installer séparément ou ensemble.

- **relais-sessions** : `/envoyer <session> :: <texte>` ou `/envoyer <session> :: @chemin/du/fichier` envoie le résultat d'une étape à une autre session Claude Code, désignée par son titre. La session destinataire reçoit l'adresse de retour et ses réponses arrivent dans la session d'origine. `/envois` liste les derniers envois. Claude peut aussi l'utiliser lui-même (« envoie ça à la session X »). Nécessite le serveur MCP Claude Code Remote (sessions cloud).
- **tableau-sessions** : panneau « Sessions et agents » à côté du chat, avec l'état (en cours, bloqué, fini, échec) et la dernière action de chaque agent et des 15 dernières sessions. Mise à jour toutes les 30 secondes et à chaque démarrage d'agent. `/tableau` le rouvre.
- **routage-modeles** : les sous-tâches simples (recherche dans les fichiers, résumé, renommage, vérification rapide) partent sur Haiku ; la réflexion et le code restent sur le modèle principal. `/routage` montre quelle tâche est partie sur quel modèle.

## Installation

Dépôt privé : le poste doit déjà avoir un accès GitHub (`gh auth login` puis `gh auth setup-git`, ou une clé SSH).

À l'invite d'une session Claude Code dans un terminal :

```
/plugin install relais-sessions --marketplace Chakirbader13/swisspro360-mods
/plugin install tableau-sessions --marketplace Chakirbader13/swisspro360-mods
/plugin install routage-modeles --marketplace Chakirbader13/swisspro360-mods
```

Depuis un shell :

```
claude plugin install relais-sessions --marketplace Chakirbader13/swisspro360-mods
claude plugin install tableau-sessions --marketplace Chakirbader13/swisspro360-mods
claude plugin install routage-modeles --marketplace Chakirbader13/swisspro360-mods
```

Dans l'application de bureau, où `/plugin` ne fonctionne pas : cliquer sur + à côté de la zone de saisie, puis Plugins, Add marketplace avec `Chakirbader13/swisspro360-mods`, puis Add plugin.

Répondre `y` à « Add marketplace? », puis choisir la portée utilisateur.
