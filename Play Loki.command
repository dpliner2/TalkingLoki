#!/bin/zsh
cd "${0:A:h}"
if ! command -v node >/dev/null; then
  echo "Loki needs Node.js. Install it from https://nodejs.org and try again."
  read -k 1 "?Press any key to close."
  exit 1
fi
exec node server.js --open
