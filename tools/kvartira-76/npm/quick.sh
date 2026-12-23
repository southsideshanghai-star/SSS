#!/bin/bash
# rebuild only the script and page
cd "$(dirname "$0")" && npx esbuild src/ui.js --bundle --minify --format=esm --target=es2021 --outfile=../site/m20/app.js --log-level=error && node -e "
const fs=require('fs');let h=fs.readFileSync('../site/index.html','utf8');const s=fs.readFileSync('src/index.html','utf8');const ph=/<div id=\"photos\">([\s\S]*?)<\/div>\n<\/section>/.exec(h)[1],pl=/aria-hidden=\"true\"><\/canvas>([\s\S]*?)<\/div>\n    <p class/.exec(h)[1];fs.writeFileSync('../site/index.html',s.replaceAll('__M__','m20').replace('__BUILD__','test-1').replace('__PHOTOS__',ph).replace('__PLAN__',pl))"
