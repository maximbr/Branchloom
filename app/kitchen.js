'use strict';
function kitchen(root, model, onChange = () => {}) {
  const safe = (s) =>
    String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  function draw() {
    const { count, base, name, items, bought } = model;
    root.innerHTML = `<article class="recipe panel stack tight">
      <div class="row between"><span class="k warm">My shopping list</span><button class="edit">Edit recipe</button></div>
      <h2 dir="auto">${safe(name)}</h2>
      <div class="row between"><b>Servings</b><div class="row">
        <button class="minus" ${count === 1 ? 'disabled' : ''} aria-label="One fewer serving">−</button>
        <output aria-live="polite">${Number(count)}</output>
        <button class="plus" ${count === 50 ? 'disabled' : ''} aria-label="One more serving">+</button>
      </div></div>
      <div>${items.map(([ingredient, amount, unit], i) => `<label class="item"><input type="checkbox" ${bought.includes(i) ? 'checked' : ''}><span dir="auto">${safe(ingredient)}</span><b>${Number(((amount * count) / base).toFixed(3)) || '&lt;0.001'} ${safe(unit)}</b></label>`).join('')}</div>
      <div class="row between"><small class="remaining" aria-live="polite"></small><button class="clear">Clear checks</button></div>
      <small>Original recipe for ${Number(base)}. Quantities round to three decimals.</small>
    </article>`;
    function tally() {
      root.querySelector('.remaining').textContent = model.items.length - model.bought.length + ' left to buy';
    }
    tally();
    root.querySelectorAll('.item input').forEach(
      (box, i) =>
        (box.onchange = () => {
          model.bought = box.checked ? [...model.bought, i] : model.bought.filter((n) => n !== i);
          tally();
          onChange();
        }),
    );
    const refresh = (where) => {
      onChange();
      draw();
      let btn = root.querySelector(where);
      if (btn?.disabled) btn = root.querySelector('.edit');
      btn?.focus({ preventScroll: true });
    };
    root.querySelector('.clear').onclick = () => {
      model.bought = [];
      refresh('.clear');
    };
    root.querySelector('.plus').onclick = () => {
      model.count++;
      refresh('.plus');
    };
    root.querySelector('.minus').onclick = () => {
      model.count--;
      refresh('.minus');
    };
    root.querySelector('.edit').onclick = () => {
      root.innerHTML = `<section class="panel stack"><h2>Your recipe</h2>
       <label>Recipe name<input class="name" value="${safe(name)}" maxlength="65" dir="auto"></label>
       <label>How many does it serve?<input class="base" type="number" min="1" max="50" value="${Number(base)}"></label>
       <label>One ingredient per line<small>Amount | Unit | Ingredient</small><textarea dir="auto" rows="6" maxlength="2000">${items.map(([n, v, u]) => safe(v + ' | ' + u + ' | ' + n)).join('\n')}</textarea></label>
       <p class="fine">Saving resets shopping checks.</p><p class="error" role="alert"></p>
       <div class="row"><button class="primary save">Save recipe</button><button class="cancel">Cancel</button></div></section>`;
      root.querySelector('.name').focus({ preventScroll: true });
      root.querySelector('.cancel').onclick = () => {
        draw();
        root.querySelector('.edit').focus({ preventScroll: true });
      };
      root.querySelector('.save').onclick = () => {
        const name = root.querySelector('.name').value.trim(),
          base = Number(root.querySelector('.base').value);
        const lines = root
          .querySelector('textarea')
          .value.trim()
          .split(/\r?\n/)
          .map((line) => line.split('|').map((x) => x.trim()));
        if (
          !name ||
          !Number.isInteger(base) ||
          base < 1 ||
          base > 50 ||
          lines.length > 40 ||
          lines.some(
            (a) =>
              a.length !== 3 || !a[1] || !a[2] || !/^\d+(\.\d{1,3})?$/.test(a[0]) || +a[0] <= 0 || +a[0] > 1e6,
          )
        ) {
          root.querySelector('.error').textContent =
            'Add a title, 1–50 servings and up to 40 lines like 240 | g | Cooked chickpeas. Use positive quantities up to 1,000,000 with up to three decimal places.';
          return;
        }
        Object.assign(model, { name, base, items: lines.map(([a, b, c]) => [c, +a, b]), bought: [] });
        refresh('.edit');
      };
    };
  }
  draw();
}
function portable(model) {
  const css = `*{box-sizing:border-box}body{margin:auto;padding:0 16px;max-width:532px;color:#173f43;background:#faf8f0;font:16px/1.5 system-ui;overflow-wrap:anywhere}
  .stack,label{display:grid;gap:14px}.panel{border:1px solid #c9dbd2;border-radius:18px;border-top:4px solid #c39a54;background:#fffef9;padding:20px}
  button,textarea,input{font:inherit;padding:10px;border:1px solid #91b7b0;border-radius:12px;color:inherit;min-width:0}
  button{border-radius:24px;min-width:44px;min-height:44px;background:#e2f4eb;cursor:pointer}.primary{background:#12635f;color:white}
  .row,.item{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.between{justify-content:space-between}
  .item{border-top:1px solid #c9dbd2;padding:11px 0}.item span{flex:1}input[type=checkbox]{width:21px;height:21px;accent-color:#12635f}
  input:checked+span{text-decoration:line-through}h2,p{margin:0}h2{font:400 1.8rem/1.1 Georgia,serif;letter-spacing:-.03em}.warm{color:#85551e;font-weight:600}pre{white-space:pre-wrap}.error{color:#8c351d}`;
  const license = `MIT License

Copyright (c) 2026 Branchloom contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;
  const config = JSON.stringify({ ...model, bought: [] }).replaceAll('<', '\\u003c');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <title>Recipe shopping list</title><style>${css}main{padding:30px 0;max-width:500px}</style>
  <main class="stack"><div id="kitchen"></div><button id="keep" class="primary">Download my version</button><p class="fine">Download after editing. Checked items reset when the file reopens.</p>
  <details><summary>Source and credits</summary><p>Adapted from the Branchloom recipe example by Branchloom contributors. You can change and share this HTML file under the MIT license.</p>
  <pre id="license">${license}</pre></details></main>
  <script>
  ${kitchen.toString()}
  ${portable.toString()}
  const model=${config};
  kitchen(document.getElementById('kitchen'),model);
  document.getElementById('keep').onclick=()=>{const a=document.createElement('a');a.download='My-Recipe.html';a.href=URL.createObjectURL(new Blob([portable(model)],{type:'text/html'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)};
  <\/script></html>`;
}
