// This client-side value identifies the Firebase app. It never grants database access.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, lstatSync } from 'node:fs';

const key = process.env.FIREBASE_WEB_API_KEY;
if (!/^AIza[A-Za-z0-9_-]{35}$/.test(key || '')) throw Error('Set FIREBASE_WEB_API_KEY for this build');

const files = ['app.js','stats.js','boards.js','app.webmanifest','grove.svg','icon-180.png','icon-192.png','icon-512.png',
  'learn.css','learn.js','maple.png','search.js','style.css','words.txt','frequencies.json','WORDS-LICENSE.txt','firebase.js'];
const expected = new Set([...files, 'index.html', 'sw.js', 'client-config.js']);
mkdirSync('dist', {recursive:true});
if (!lstatSync('dist').isDirectory()) throw Error('Expected a directory for dist');
for (const entry of readdirSync('dist', {withFileTypes:true})) {
  if (!expected.has(entry.name) || !entry.isFile()) throw Error('Unexpected entry in dist. Check before publishing.');
}
for (const name of [...files,'index.html','sw.js']) {
  if (!lstatSync(name).isFile()) throw Error('Only regular files are permitted');
}
for (const name of files) copyFileSync(name, 'dist/'+name);
writeFileSync('dist/client-config.js','window.trainerWebKey='+JSON.stringify(key)+';\n');

// Pages does not serve headers from firebase.json. Set supported policies in the HTML.
const policy = [
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "form-action 'self'",
  "script-src 'self' https://apis.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self' https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://word-hunt-trainer.firebaseapp.com",
  "frame-src https://word-hunt-trainer.firebaseapp.com https://accounts.google.com",
  "worker-src 'self'"
].join('; ');
const html=readFileSync('index.html','utf8')
  .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="'+policy+'">\n<meta name="referrer" content="strict-origin-when-cross-origin">')
  .replace('<script src="./firebase.js"', '<script src="./client-config.js" defer></script>\n<script src="./firebase.js"');
const sw=readFileSync('sw.js','utf8')
  .replace("'./firebase.js',", "'./client-config.js', './firebase.js',")
  .replace('(app|firebase|','(app|client-config|firebase|');
if (!html.includes('Content-Security-Policy') || !html.includes('./client-config.js') || !sw.includes('./client-config.js')) throw Error('Missing browser configuration');
writeFileSync('dist/index.html',html);
writeFileSync('dist/sw.js',sw);
