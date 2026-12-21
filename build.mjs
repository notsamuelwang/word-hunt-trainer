// Only the public Firebase web identifier belongs in the browser build.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
const key = process.env.FIREBASE_WEB_API_KEY;
if (!/^AIza[A-Za-z0-9_-]{35}$/.test(key || '')) throw Error('Set FIREBASE_WEB_API_KEY in .env');
const files = ['app.js','boards.js','app.webmanifest','grove.svg','icon-180.png','icon-192.png','icon-512.png',
  'learn.css','learn.js','maple.png','search.js','style.css','words.txt','frequencies.json','WORDS-LICENSE.txt','firebase.js'];
mkdirSync('dist',{recursive:true});
for (const name of files) copyFileSync(name, 'dist/'+name);
writeFileSync('dist/client-config.js','window.trainerWebKey='+JSON.stringify(key)+';\n');
writeFileSync('dist/index.html',readFileSync('index.html','utf8').replace(
  '<script src="./firebase.js"', '<script src="./client-config.js" defer></script>\n<script src="./firebase.js"'));
writeFileSync('dist/sw.js',readFileSync('sw.js','utf8').replace(
  "'./firebase.js',", "'./client-config.js', './firebase.js',").replace('(app|firebase|','(app|client-config|firebase|'));
