'use strict';
// Picks the channel for one person: Telegram when it is linked, email when Telegram is missing or failed.
var users = require('./home-users');
var bot = require('./home-bot');
var mailer = require('./home-mailer');

// msg: { lang, title, text, url, occId? } → true when at least one channel took it
async function notifyUser(user, msg) {
  if (user.tgUserId && !user.tgBlocked) {
    var r = await bot.sendReminder(user.tgUserId, msg);
    if (r === 'sent') return true;
    if (r === 'blocked') await users.setTgBlocked(user.id, true);
  }
  if (!user.email) return false;
  return mailer.sendReminder(user.email, msg);
}

module.exports = { notifyUser: notifyUser };
