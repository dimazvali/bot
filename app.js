var createError = require('http-errors');
var express = require('express');
var path = require('path');
var cookieParser = require('cookie-parser');
var compression = require('compression');
var logger =      require('morgan');
var bodyParser =  require('body-parser');
var requestLanguage = require('express-request-language');
var vhost = require('vhost');
var subdomain = require('express-subdomain');

const { devlog, alertMe } = require('./routes/common');

require('dotenv').config()


var app = express();


// gzip for text responses (HTML with inlined CSS, JSON, SVG…). Explicitly skip
// text/event-stream: compression buffers writes until flush/threshold, which
// would stall the tbilisi-events collect progress stream (SSE).
app.use(compression({
  filter: function(req, res) {
    if (res.getHeader('Content-Type') === 'text/event-stream') return false;
    return compression.filter(req, res);
  },
}));

app.use(cookieParser(process.env.papersToken));

// view engine setup
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'pug');
// Express only caches compiled views when NODE_ENV=production, which isn't set here — without it every
// res.render re-reads and re-compiles the templates. Locally (develop=true in .env) keep live template edits.
if (process.env.develop !== 'true') app.enable('view cache');

// Server-Timing: app (until res.render) / render (pug) — see DevTools → Network → Timing
app.use(require('./lib/server-timing'));

app.use(logger('dev'));

app.use(express.urlencoded({ extended: false }));

app.use(requestLanguage({
  languages: [`ru-RU`,'en-EN'],
}));

app.use(express.json({limit: '50mb'}));

app.use(bodyParser.json({limit: '50mb'}))

bodyParser.json({limit: '50mb'})

process.on('warning', e => console.warn(e.stack));

app.use(vhost(`cyprus.*.*`, require('./routes/cyprus')))
app.use(vhost(`cyprus.localhost`, require('./routes/cyprus')))
app.use(vhost('dimazvali.com',     require('./routes/dimazvali')))
app.use(vhost('www.dimazvali.com', require('./routes/dimazvali')))
app.use(vhost(`dimazvali.*.*`,     require('./routes/dimazvali')))
app.use(vhost(`dimazvali.localhost`,require('./routes/dimazvali')))
app.use('/dimazvali',              require('./routes/dimazvali'));


app.use(vhost(`bot.*.*`,require('./routes/dimazvali')))
app.use(vhost('bot.localhost', require('./routes/dimazvali')))

app.use(vhost('it.dimazvali.com', require('./routes/it')))
app.use(vhost('it.*.*',          require('./routes/it')))
app.use(vhost('it.localhost',    require('./routes/it')))

app.use(vhost('photo2.*.*', require('./routes/photo2')))
app.use(vhost('photo2.localhost', require('./routes/photo2')))
// photo.dimazvali.com serves the v2 redesign: routes/photo-v2.js wraps routes/photo.js (same data, URLs, forms,
// admin) and only swaps the views. ROLLBACK: point these two lines back at ./routes/photo.
app.use(vhost('photo.*.*', require('./routes/photo-v2')))
app.use(vhost('photo.localhost', require('./routes/photo-v2')))
// Same redesign on the old preview host — noindex (see routes/photo-v2.js).
app.use(vhost('photo-v2.*.*', require('./routes/photo-v2')))
app.use(vhost('photo-v2.localhost', require('./routes/photo-v2')))

app.use(vhost('eka.*.*', require('./routes/eka')))
app.use(vhost('eka.localhost', require('./routes/eka')))

app.use(vhost('tbiliseli.*.*', require('./routes/tbiliseli')))
app.use(vhost('tbiliseli.localhost', require('./routes/tbiliseli')))
app.use(vhost('tbiliseli.com', require('./routes/tbiliseli')))
app.use(vhost('www.tbiliseli.com', require('./routes/tbiliseli')))

app.use(vhost('pelamushi.*.*', require('./routes/pelamushi')))
app.use(vhost('pelamushi.localhost', require('./routes/pelamushi')))

app.use(vhost('pelamushi.ge', require('./routes/pelamushi')))
app.use(vhost('www.pelamushi.ge', require('./routes/pelamushi')))

app.use(vhost('qr.dimazvali.com', require('./routes/qr')))
app.use(vhost('qr.*.*', require('./routes/qr')))
app.use(vhost('qr.localhost', require('./routes/qr')))


app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '1y',
  immutable: true,
}));





app.use('/proxy',        require('./routes/proxy'));
app.use('/test',        require('./routes/test'));
app.use('/homeless',        require('./routes/homelessBot'));

// Tbilisi Events is reachable two ways: under the /tbilisi-events path on the
// main site, and as the whole events.tbiliseli.com subdomain. The routers build
// every link from `req.teBase`, so the same instances serve both mounts.
var tbilisiEventsRouter = require('./routes/tbilisi-events');
var tbilisiEventsAdminRouter = require('./routes/tbilisi-events-admin');
function tbilisiEventsBase(base) {
  return function(req, _res, next) { req.teBase = base; next(); };
}

app.use('/tbilisi-events/admin', tbilisiEventsBase('/tbilisi-events'), tbilisiEventsAdminRouter);
app.use('/tbilisi-events', tbilisiEventsBase('/tbilisi-events'), tbilisiEventsRouter);

var eventsHost = express();
// Sub-apps do not inherit view settings from the parent — set them so res.render
// (including the shared error page) resolves the same pug views.
eventsHost.set('views', app.get('views'));
eventsHost.set('view engine', app.get('view engine'));
eventsHost.set('view cache', app.get('view cache'));
eventsHost.use(tbilisiEventsBase(''));
eventsHost.use('/admin', tbilisiEventsAdminRouter);
eventsHost.use('/', tbilisiEventsRouter);
app.use(vhost('events.tbiliseli.com', eventsHost));
app.use(vhost('events.*.*', eventsHost));
app.use(vhost('events.localhost', eventsHost));

// Memories: an admin-authored place+photos gallery with an AR viewer.
// routes/memories.js must be required first — it initializes the 'memories'
// Firebase app that routes/memories-admin.js expects to already exist.
var memoriesRouter = require('./routes/memories');
var memoriesAdminRouter = require('./routes/memories-admin');
var memoriesHost = express();
memoriesHost.set('views', app.get('views'));
memoriesHost.set('view engine', app.get('view engine'));
memoriesHost.set('view cache', app.get('view cache'));
memoriesHost.use('/admin', memoriesAdminRouter);
memoriesHost.use('/', memoriesRouter);
app.use(vhost('memories.dimazvali.com', memoriesHost));
app.use(vhost('memories.*.*', memoriesHost));
app.use(vhost('memories.localhost', memoriesHost));

// Home: chores for guests and kids while the owner is away (lib/home-*.js).
var homeHost = express();
homeHost.set('views', app.get('views'));
homeHost.set('view engine', app.get('view engine'));
homeHost.set('view cache', app.get('view cache'));
homeHost.use('/', require('./routes/home'));
app.use(vhost('home.dimazvali.com', homeHost));
app.use(vhost('home.*.*', homeHost));
app.use(vhost('home.localhost', homeHost));



// app.use(vhost(`neva.localhost`,require('./routes/neva')))
// app.use(vhost(`neva.*.*`,require('./routes/neva')))
// app.use('/neva',       require('./routes/neva'));

// app.use('/auditoria',           require('./routes/auditoriaBot'));
// app.use(vhost(`auditoria.*.*`,  require('./routes/auditoriaBot')))
// app.use(vhost(`au.localhost`,   require('./routes/auditoriaBot')))


// let auRouter = require('./routes/auditoriaBot')

// app.use('/wine/',       require('./routes/wineBot'));
// app.use('/igrik',       require('./routes/igrikBot'));


// app.use('/paper/slack',       require('./routes/papers/slack'));
// app.use('/paper/admin',       require('./routes/papers/admin'));
// app.use('/paper/api',         require('./routes/papers/api'));
// app.use('/paper',             require('./routes/papersBot').router);


// app.use(vhost(`papers.*.*`,require('./routes/papersBot').router));

// app.use(require('./routes/papers/crons'));



// app.use('/sss',         require('./routes/sss'));
// app.use('/kaha',        require('./routes/kaha'));
// app.use('/wtg',         require('./routes/wtgBot'));



// app.use('/cyprus',      require('./routes/cyprus'));
// app.use('/ps',          require('./routes/psBot'));
// app.use('/vz',          require('./routes/vzBot'));
// app.use('/books',       require('./routes/booksBot'));

// app.use('/hz',              require('./routes/hz'));



// app.use(`/dash`,            require('./routes/dashBot'))
// app.use('/autoshell',       require('./routes/autoShellBot'));
// app.use('/stalker',       require('./routes/stalkerBot'));
// app.use('/reestr',       require('./routes/reestrBot'));


// catch 404 and forward to error handler
app.use((req,res,next)=>{
  // devlog(req);
  // if(!process.env.develop) alertMe({
  //   text: `404: ${req.originalUrl}`
  // })
  next()
})

app.use(function(req, res, next) {
  next(createError(404));
});

// error handler
app.use(function(err, req, res, next) {
  // set locals, only providing error in development
  res.locals.message = err.message;
  res.locals.error = req.app.get('env') === 'development' ? err : {};

  // render the error page
  res.status(err.status || 500);
  res.render('error');
});

process.on('exit', function(code){ 
  return alertMe({
    text: `Exiting with code ${code}`
  }); 
});


module.exports = app;