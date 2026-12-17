'use strict';
// Reads a venue's home page and picks up its public contacts. The address may come from OpenStreetMap,
// where anyone can write anything, so only public hosts on the standard ports are fetched, redirects included.
var dns = require('dns');
var http = require('http');
var https = require('https');
var net = require('net');
var axios = require('axios');
var cheerio = require('cheerio');

var MAX_REDIRECTS = 4;
var NOT_PROFILES = ['p', 'reel', 'reels', 'explore', 'stories', 'accounts', 'tv', 'share', 'direct', 'about', 'legal', 'developer'];

var blocked = new net.BlockList();
[['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]].forEach(function(r) { blocked.addSubnet(r[0], r[1], 'ipv4'); });
var globalV6 = new net.BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
var tunnelV6 = new net.BlockList(); // 6to4 and Teredo carry an IPv4 address inside
tunnelV6.addSubnet('2002::', 16, 'ipv6');
tunnelV6.addSubnet('2001::', 32, 'ipv6');

function isPublicIp(ip) {
  if (net.isIPv4(ip)) return !blocked.check(ip, 'ipv4');
  return net.isIPv6(ip) && globalV6.check(ip, 'ipv6') && !tunnelV6.check(ip, 'ipv6');
}

// Checked in the connection's own lookup, so the address that was checked is the one connected to.
function publicLookup(host, options, cb) {
  if (typeof options === 'function') { cb = options; options = {}; }
  dns.lookup(host, options, function(err, address, family) {
    if (err) return cb(err);
    var list = Array.isArray(address) ? address.map(function(a) { return a.address; }) : [address];
    if (!list.length || !list.every(isPublicIp)) return cb(new Error('адрес во внутренней сети'));
    cb(null, address, family);
  });
}
var agents = { httpAgent: new http.Agent({ lookup: publicLookup }), httpsAgent: new https.Agent({ lookup: publicLookup }) };

function assertFetchable(href) {
  var u = new URL(href);
  // an IP in the address skips the lookup above
  if (!/^https?:$/.test(u.protocol) || u.port || net.isIP(u.hostname.replace(/^\[|\]$/g, ''))) throw new Error('такой адрес не открываю');
  return u.href;
}

async function fetchPage(href) {
  for (var i = 0; i <= MAX_REDIRECTS; i++) {
    var res = await axios.get(assertFetchable(href), Object.assign({
      timeout: 15000, maxRedirects: 0, proxy: false, maxContentLength: 5 * 1024 * 1024, responseType: 'text',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; venue-finder/1.0)', 'Accept-Language': 'en,ka;q=0.8,ru;q=0.7' },
      validateStatus: function(s) { return s >= 200 && s < 400; },
    }, agents));
    if (res.status < 300) return String(res.data);
    if (!res.headers.location) throw new Error('редирект без адреса');
    href = new URL(res.headers.location, href).href;
  }
  throw new Error('слишком много редиректов');
}

function decode(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }

// → { instagram, contact }, empty strings for what is not there
function extractContacts(html) {
  var $ = cheerio.load(html);
  var instagram = '';
  var phone = '';
  var email = '';
  $('a[href]').each(function(i, a) {
    var href = String($(a).attr('href')).trim();
    var ig = /^(?:https?:)?\/\/(?:www\.|m\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i.exec(href);
    if (ig && !instagram && NOT_PROFILES.indexOf(ig[1].toLowerCase()) === -1) instagram = ig[1];
    if (!phone && /^tel:/i.test(href)) phone = decode(href.slice(4)).replace(/[^\d+() -]/g, '').trim();
    if (!email && /^mailto:/i.test(href)) {
      var m = decode(href.slice(7).split('?')[0]).trim();
      if (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(m)) email = m;
    }
  });
  return { instagram: instagram, contact: [phone, email].filter(Boolean).join(', ') };
}

async function collect(website) { return extractContacts(await fetchPage(website)); }

module.exports = { collect: collect, extractContacts: extractContacts, isPublicIp: isPublicIp, assertFetchable: assertFetchable };
