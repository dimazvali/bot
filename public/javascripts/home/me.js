// The picture in the profile is cropped and shrunk here, so a photo of any size and format the browser
// can open is a small upload.
(function() {
  var tr = window.homeI18n;
  var input = document.getElementById('photo');
  var error = document.getElementById('photo-error');
  var button = document.getElementById('photo-pick');
  var SIZE = 512;

  async function shrink(file) {
    var url = URL.createObjectURL(file);
    try {
      var img = new Image();
      img.src = url;
      await img.decode();
      var side = Math.min(img.naturalWidth, img.naturalHeight);
      var canvas = document.createElement('canvas');
      canvas.width = canvas.height = SIZE;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; // under transparent pictures
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, SIZE, SIZE);
      return await new Promise(function(done) { canvas.toBlob(done, 'image/jpeg', .9); });
    } finally { URL.revokeObjectURL(url); }
  }

  button.addEventListener('click', function() { input.click(); });
  input.addEventListener('change', async function() {
    var file = input.files[0];
    input.value = '';
    if (!file) return;
    error.hidden = true;
    button.setAttribute('aria-busy', 'true');
    button.disabled = true;
    try {
      var r = await fetch('/me/avatar', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', Accept: 'application/json' }, body: await shrink(file) });
      if (!r.ok) throw new Error();
      location.replace('/me');
    } catch (e) {
      error.textContent = tr('Фото не загрузилось. Попробуйте другое.');
      error.hidden = false;
      button.removeAttribute('aria-busy');
      button.disabled = false;
    }
  });
})();
