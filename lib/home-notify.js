'use strict';
// Picks the channels for one person: Telegram and the devices with push, both at once. Email only when
// neither of them took the message.
var users = require('./home-users');
var bot = require('./home-bot');
var push = require('./home-push');
var mailer = require('./home-mailer');

async function telegram(user, msg) {
  if (!user.tgUserId || user.tgBlocked) return false;
  var r = await bot.sendReminder(user.tgUserId, msg);
  if (r === 'blocked') await users.setTgBlocked(user.id, true);
  return r === 'sent';
}

function devices(user, msg) {
  if (!user.pushDevices) return false;
  return push.send(user, msg).catch(function(e) { console.error('[home-notify] push:', e.message); return false; });
}

// Is there a way to remind this person at all?
function reachable(user) { return !!(user.email || user.pushDevices || (user.tgUserId && !user.tgBlocked)); }

// msg: { lang, title, text, url, occId?, photos? (JPEG buffers, Telegram only) }
// opts.mail === false: news that is not worth a letter. → true when at least one channel took it
async function notifyUser(user, msg, opts) {
  var took = await Promise.all([telegram(user, msg), devices(user, msg)]);
  if (took.some(Boolean)) return true;
  if (!user.email || (opts && opts.mail === false)) return false;
  return mailer.sendReminder(user.email, msg);
}

module.exports = { notifyUser: notifyUser, reachable: reachable };
