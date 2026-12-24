// What it.dimazvali.com/admin/lab sets for the dimazvali.com/lab/ index, kept in one Firestore doc (lab_index/state,
// in the "it" project, which that admin owns) on top of PROJECTS in lib/lab-index-page.js (the cards' texts stay in code).
// Both sites run in one process: routes/it-admin.js loads and saves the state, routes/dimazvali.js renders with current().
//   projects: { <id>: { hidden, mine (1–5), born ('YYYY-MM-DD') } } — id is the card's thumb name;
//   order: [id, ...] — my own order (the 'top' sort); projects missing from it go first, newest first;
//   def: the sort of the bare /lab/ (one of SORTS).
var COLL = 'lab_index', DOC = 'state';
var SORTS = ['top', 'new', 'views', 'mine'];
var DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function empty() { return { projects: {}, order: [], def: 'new' }; }
function id(p) { return p.thumb; }

// the admin form (or a stored doc) → a clean state, only for known ids
function clean(body, ids) {
    var out = empty(), known = {};
    ids.forEach(function (i) { known[i] = 1; });
    var ps = body && typeof body.projects === 'object' && body.projects || {};
    Object.keys(ps).forEach(function (k) {
        if (!known[k] || !ps[k] || typeof ps[k] !== 'object') return;
        var x = ps[k], o = {};
        if (x.hidden === true) o.hidden = true;
        var m = +x.mine;
        if (m >= 1 && m <= 5 && m === Math.round(m)) o.mine = m;
        if (typeof x.born === 'string' && DATE.test(x.born)) o.born = x.born;
        if (Object.keys(o).length) out.projects[k] = o;
    });
    var seen = {};
    out.order = (Array.isArray(body && body.order) ? body.order : []).filter(function (k) {
        return typeof k === 'string' && known[k] && !seen[k] && (seen[k] = 1);
    });
    if (body && SORTS.indexOf(body.def) >= 0) out.def = body.def;
    if (out.def === 'top' && !out.order.length) out.def = 'new';
    return out;
}

// PROJECTS with the state on top: every project (hidden ones too) as a copy with hidden/mine/born set
function apply(projects, state) {
    return projects.map(function (p) {
        var s = state.projects[id(p)] || {};
        return Object.assign({}, p, { hidden: !!s.hidden, mine: s.mine || null, born: s.born || p.born });
    });
}

// the state the /lab/ page renders with: empty until the it admin has loaded it
var cur = empty();
function current() { return cur; }
function set(state) { cur = state; }

function create(db) {
    var ref = db.collection(COLL).doc(DOC);
    return {
        load: function (ids) { return ref.get().then(function (d) { return d.exists ? clean(d.data(), ids) : empty(); }); },
        save: function (state, by) { return ref.set(Object.assign({}, state, { by: by || null, at: new Date() })); },
    };
}

module.exports = { SORTS: SORTS, empty: empty, id: id, clean: clean, apply: apply, create: create, current: current, set: set };
