-- 006_cle_import.sql — reprise d'un import interrompu sans doublon (r12)
--
-- Contexte : un fichier de ~1,2 Mo produit ~4 800 lignes, envoyées en lots de
-- 400 (limite Vercel de 4,5 Mo par requête → erreur 413 si envoi monolithique).
-- Si le réseau lâche au lot 7/12, l'utilisateur relance l'import du même
-- fichier. Sans clé de reprise, le lot 0 créait un SECOND pava_fichiers et
-- les lignes étaient dupliquées.
--
-- cle_import = empreinte stable de (commande, nom de fichier, feuilles, mois).
-- Le client l'envoie avec chaque lot ; le serveur retrouve le fichier
-- existant et continue à l'alimenter (les lots déjà reçus sont ignorés).

ALTER TABLE pava_fichiers ADD COLUMN IF NOT EXISTS cle_import TEXT;
CREATE INDEX IF NOT EXISTS pava_fichiers_cle_import_idx ON pava_fichiers (commande_id, cle_import);
