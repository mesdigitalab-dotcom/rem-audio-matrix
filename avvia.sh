#!/usr/bin/env bash
# bash avvia.sh        -> DEMO (senza hardware)
# bash avvia.sh reale  -> matrice e camera vere
set -e
cd "$(dirname "$0")"
if [ "$1" = "reale" ]; then export SIMULATE=0; MODO="REALE"; else export SIMULATE=1; MODO="DEMO"; fi
pkill -f "python.*app\.py" 2>/dev/null || true
echo "Preparazione in corso..."
python -m pip install -q -r backend/requirements.txt
(cd frontend && npm install --silent && npm run build --silent)
if [ -n "$CODESPACE_NAME" ]; then
  URL="https://${CODESPACE_NAME}-8888.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}"
else
  URL="http://localhost:8888"
fi
echo
echo "=============================================="
echo " AudioMatrix - modalità $MODO"
echo " Porta: 8888"
echo " Apri:  $URL"
[ "$SIMULATE" = "1" ] && echo " Login demo: demo / demo"
echo " Per fermare: Ctrl+C"
echo "=============================================="
cd backend && exec python app.py