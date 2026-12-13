// The sample wall on the landing page: tiles can be ticked, nothing is saved.
(function() {
  var tr = window.homeI18n;
  var tiles = [].slice.call(document.querySelectorAll('.landing .chore'));
  tiles.forEach(function(li) {
    var tick = li.querySelector('.tick');
    tick.addEventListener('click', function() {
      var done = !li.classList.contains('done');
      li.classList.toggle('done', done);
      li.classList.toggle('just', done);
      tick.setAttribute('aria-pressed', String(done));
      var left = tiles.filter(function(x) { return !x.classList.contains('done'); }).length;
      document.getElementById('demo-left').textContent = left ? tr('Осталось {left} из {total}.', { left: left, total: tiles.length }) : tr('Всё сделано.');
    });
  });
})();
