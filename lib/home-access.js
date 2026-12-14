'use strict';
// Who may do what in a calendar of home.dimazvali.com. The role belongs to the calendar, not to the
// user: the same person owns one calendar and is a guest in another.
var data = require('./home-data');

var GUEST_ACTIONS = ['view', 'complete', 'take'];

// → { cal, role: 'owner'|'guest' }, or null for strangers and unknown ids alike
async function load(calendarId, uid) {
  if (!uid) return null;
  var cal = await data.getCalendar(calendarId);
  if (!cal) return null;
  if (cal.ownerId === uid) return { cal: cal, role: 'owner' };
  return (await data.getMember(calendarId, uid)) ? { cal: cal, role: 'guest' } : null;
}

function can(role, action) {
  return role === 'owner' || (role === 'guest' && GUEST_ACTIONS.indexOf(action) !== -1);
}

module.exports = { load: load, can: can };
