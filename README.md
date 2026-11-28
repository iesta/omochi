# omochi

Suivi de BTC, ETH, BNB, SOL et LTC — mobile vertical, mêmes thèmes que ometeo.

- zéro dépendance, trois fichiers (`index.html`, `styles.css`, `app.js`)
- données [CoinGecko](https://www.coingecko.com/en/api) (aucune clé, CORS ouvert)
- prix, variation 24 h, graphe avec 9 périodes, volume, capitalisation
- bascule € / $, rafraîchissement chaque minute, cache local hors ligne
- PWA installable : manifeste, icônes maskables, métadonnées Open Graph

## Captures

| BTC — Aether | ETH — Paper | BNB — Mint |
|:--:|:--:|:--:|
| <img src="shots/btc.webp" width="230" alt="BTC en euros, thème Aether"> | <img src="shots/eth.webp" width="230" alt="ETH en euros, thème Paper"> | <img src="shots/bnb.webp" width="230" alt="BNB en euros, thème Mint"> |

## Thèmes

Le bouton ◐ de la barre ouvre la feuille **Affichage** (palettes + taille du
texte). Les deux choix sont gardés dans `localStorage` (`omochi.theme`,
`omochi.fs`) et appliqués avant le premier rendu, sans flash.

| id | nom | couleur |
|---|---|---|
| `aether` | Aether | violet, thème actif d'Omarchy (défaut) |
| `lumon` | Lumon | bleu glacé |
| `black-sand` | Black Sand | acier neutre |
| `tokyorain` | Tokyo Rain | noir profond, cyan |
| `forest` | Forest Night | vert menthe |
| `dusk` | Dusk | sable et bleu |
| `dawn` | Dawn | blanc bleuté, portage d'`omalaunch-dawn` |
| `paper` | Paper | crème et terracotta |
| `mint` | Mint | blanc verdâtre |

Chaque thème ne définit qu'une poignée de couleurs ; le reste (filets, halos,
fonds, hausse/baisse) est dérivé en `color-mix()`.

## Graphe

Le libellé au centre du graphe fait défiler les périodes : **1 H · 4 H · 12 H ·
24 H · 3 J · 7 J · 1 M · 3 M · 1 A**.

Les sources sont choisies pour ménager l'API publique :

| période | source |
|---|---|
| 12 H, 24 H, 3 J, 7 J | la série horaire de 7 jours déjà incluse dans la réponse des prix — **aucune requête** |
| 1 H, 4 H | une série de 5 minutes (`market_chart?days=1`), demandée une fois puis gardée |
| 1 M, 3 M, 1 A | `market_chart` sur 30 / 90 / 365 jours, à la demande |

Une seule requête de graphe par affichage ; en cas de refus (429) la période
affiche « Série indisponible » pendant une minute avant de réessayer. La
variation en haut à droite du graphe suit la période sélectionnée, celle sous
le prix reste la variation 24 h.

## Données

`/coins/markets` de CoinGecko, en une requête pour les cinq marchés :
prix, variation 24 h et 7 j, haut/bas 24 h, volume, capitalisation et
sparkline 7 jours. L'API publique est limitée en débit : l'app rafraîchit
toutes les 60 s et sert le dernier relevé en cache si l'appel échoue.

## Mise à jour

Le service worker rafraîchit **toujours le code depuis le réseau** (`app.js`,
`styles.css`, HTML) et ne garde le cache que hors ligne : un rechargement suffit
à prendre la dernière version, sans attendre un aller-retour de cache.

## Hébergement local

Servi tel quel, sans build, par un service systemd utilisateur
(`~/.config/systemd/user/omochi.service`, port **8802**, démarré au boot).

```sh
systemctl --user status omochi
systemctl --user restart omochi
```

La géolocalisation n'ayant pas d'usage ici, HTTP suffit ; pour installer la PWA
sur un téléphone, il faut une origine sécurisée (HTTPS).

## Typo

JetBrains Mono (repli Agave Nerd Font Mono) et Space Grotesk pour les chiffres.
Le visuel de partage `og.png` est rendu depuis `tools/og.html`.
