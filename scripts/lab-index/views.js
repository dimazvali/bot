// Refresh lib/lab-views.json from GA4: node scripts/lab-index/views.js [service-account-key.json]
// The key defaults to ~/.config/gcp/dimazvalimisc-sa.json (the Firestore service account, Viewer in GA).
var fs = require('fs');
var path = require('path');
var os = require('os');
var views = require('../../lib/lab-views');
var PROJECTS = require('../../lib/lab-index-page').PROJECTS;

var keyFile = process.argv[2] || path.join(os.homedir(), '.config', 'gcp', 'dimazvalimisc-sa.json');
var key = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
views.refresh(key, PROJECTS.map(function (p) { return p.href; })).then(function (d) {
    fs.writeFileSync(views.FILE, JSON.stringify(d, null, 1) + '\n');
    console.log(d);
}, function (e) { console.error(e.message); process.exit(1); });
