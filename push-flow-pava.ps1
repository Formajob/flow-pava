# ═══════════════════════════════════════════════════════════════════
#  Push Flow PAVA → GitHub (déclenche le redéploiement Vercel)
#  À exécuter dans PowerShell, dans le dossier du projet
#  (là où se trouvent package.json et le dossier src)
# ═══════════════════════════════════════════════════════════════════

# ── 1. Aller dans le dossier du projet (adapter le chemin) ──────────
cd "C:\Users\VotreNom\flow-pava-next"

# ── 2. Vérifier les fichiers modifiés ─────────────────────────────────
git status

# ── 3. Ajouter les fichiers ───────────────────────────────────────────
#     (.env.local est exclu automatiquement par .gitignore — ne jamais
#      committer les clés Supabase !)
git add .

# ── 4. Commit ─────────────────────────────────────────────────────────
git commit -m "r13 : fichier Prime ignore (grille, pas une facture) + statuts facturables + 65 par ligne + CELL x qte + R14/R15 + recalcul des totaux"
#     ⚠️  AVANT de pousser, exécuter la migration supabase/migrations/006_cle_import.sql
#         (Dashboard Supabase → SQL Editor → coller le contenu → Run)

# ── 5. Pousser ────────────────────────────────────────────────────────
#     (adapter 'main' si votre branche s'appelle 'master')
git push origin main

# ═══════════════════════════════════════════════════════════════════
#  Si le dépôt Git n'existe pas encore (zip fraîchement extrait),
#  décommentez ces lignes à la place des étapes 2 à 5 :
# ═══════════════════════════════════════════════════════════════════
# git init
# git add .
# git commit -m "Flow PAVA r13"
# git branch -M main
# git remote add origin https://github.com/VOTRE-COMPTE/flow-pava.git
# git push -u origin main

# ═══════════════════════════════════════════════════════════════════
#  Alternative : déploiement direct avec Vercel CLI (sans GitHub)
# ═══════════════════════════════════════════════════════════════════
# npm install -g vercel
# vercel login
# vercel --prod
