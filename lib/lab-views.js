// Page views of the /lab/ projects, from GA4 (property 540365936, all time), for the cards and the sort on /lab/.
// lib/lab-views.json holds the last counts (written by `node scripts/lab-index/views.js`), so the page has numbers
// at once; the server then refreshes them in memory once a day (start() in routes/dimazvali.js) with the same
// service account as Firestore. Without credentials, or when GA fails, the file's numbers stay.
var fs = require('fs');
var path = require('path');

var FILE = path.join(__dirname, 'lab-views.json');
var PROPERTY = '540365936';
// a project's pages: host + path prefix (with and without the trailing slash, and its sub-pages, e.g. /lab/streets/spb/)
var SOURCES = {
    '/lab/': { host: 'dimazvali.com' },
    'https://it.dimazvali.com/blackout': { host: 'it.dimazvali.com', prefix: '/blackout' },
};
function source(href) {
    if (SOURCES[href]) return SOURCES[href];
    var m = /^\/lab\/([^/]+)\/$/.exec(href);
    return m ? { host: 'dimazvali.com', prefix: '/lab/' + m[1] } : null;
}

var data = { at: null, views: {} };
try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {}

// rows: [[host, pagePath, views], ...] → { href: views } for the given project hrefs
function tally(rows, hrefs) {
    var out = {};
    hrefs.forEach(function (href) {
        var s = source(href); if (!s || !s.prefix) return;
        out[href] = rows.reduce(function (n, r) {
            var p = r[1];
            return r[0] === s.host && (p === s.prefix || p.indexOf(s.prefix + '/') === 0) ? n + r[2] : n;
        }, 0);
    });
    return out;
}

// credentials: { client_email, private_key } (or a key file's contents)
function fetchRows(credentials) {
    var { JWT } = require('google-auth-library');
    var client = new JWT({ email: credentials.client_email, key: credentials.private_key, scopes: ['https://www.googleapis.com/auth/analytics.readonly'] });
    return client.request({
        url: 'https://analyticsdata.googleapis.com/v1beta/properties/' + PROPERTY + ':runReport',
        method: 'POST',
        data: {
            dateRanges: [{ startDate: '2025-01-01', endDate: 'today' }],
            dimensions: [{ name: 'hostName' }, { name: 'pagePath' }],
            metrics: [{ name: 'screenPageViews' }],
            // only the lab's own paths, so the row limit never cuts a project off
            dimensionFilter: { orGroup: { expressions: ['/lab/', '/blackout'].map(function (v) {
                return { filter: { fieldName: 'pagePath', stringFilter: { matchType: 'BEGINS_WITH', value: v } } };
            }) } },
            limit: 10000,
        },
    }).then(function (r) {
        return (r.data.rows || []).map(function (row) { return [row.dimensionValues[0].value, row.dimensionValues[1].value, +row.metricValues[0].value]; });
    });
}

function refresh(credentials, hrefs) {
    return fetchRows(credentials).then(function (rows) {
        data = { at: new Date().toISOString().slice(0, 10), views: tally(rows, hrefs) };
        return data;
    });
}

var timer = null;
function start(credentials, hrefs) {
    if (timer || !credentials || !credentials.private_key) return;
    var run = function () { refresh(credentials, hrefs).catch(function (e) { console.warn('lab views: ' + e.message); }); };
    run();
    timer = setInterval(run, 24 * 3600 * 1000);
    if (timer.unref) timer.unref();
}

function get(href) { var v = data.views[href]; return typeof v === 'number' ? v : null; }

module.exports = { FILE: FILE, get: get, start: start, refresh: refresh, tally: tally, data: function () { return data; } };
