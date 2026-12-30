/* KarobarSaathi Tool Premium — shared client module.
 * Zero dependencies except Razorpay checkout.js (loaded on demand).
 * API base defaults to production; override via window.KS_API before load.
 */
(function () {
  'use strict';
  var API = (window.KS_API || 'https://karobarsaathi.co.in');

  // tool page slug -> store product slug (must match config/products.ts)
  var PRODUCTS = {
    'gst-calculator':      { product: 'tool-gst-calculator',      price: 99,  name: 'GST Calculator Premium' },
    'upi-qr-generator':    { product: 'tool-upi-qr',             price: 149, name: 'UPI QR Generator Premium' },
    'hsn-finder':          { product: 'tool-hsn-finder',         price: 149, name: 'HSN Finder Premium' },
    'resume-checker':      { product: 'tool-resume-checker',      price: 99,  name: 'Resume Checker Premium' },
    'salary-calculator':   { product: 'tool-salary-calculator',  price: 99,  name: 'Salary Calculator Premium' },
    'profit-calculator':   { product: 'tool-profit-calculator',  price: 149, name: 'Profit Calculator Premium' }
  };

  function licKey(tool) { return 'ks_lic_' + tool; }
  function okKey(tool) { return 'ks_licok_' + tool; }

  function getLicense(tool) {
    try { return localStorage.getItem(licKey(tool)) || ''; } catch (e) { return ''; }
  }
  function setLicense(tool, key) {
    try { localStorage.setItem(licKey(tool), key); } catch (e) {}
  }
  function clearLicense(tool) {
    try { localStorage.removeItem(licKey(tool)); localStorage.removeItem(okKey(tool)); } catch (e) {}
  }

  // Returns 'premium' | 'free' | 'checking'
  function status(tool, cb) {
    var key = getLicense(tool);
    if (!key) { if (cb) cb('free'); return 'free'; }
    var cached = null;
    try { cached = JSON.parse(localStorage.getItem(okKey(tool)) || 'null'); } catch (e) {}
    if (cached && cached.until > Date.now()) {
      if (cb) cb('premium');
      return 'premium';
    }
    if (cb) cb('checking');
    fetch(API + '/api/tools/license?product=' + encodeURIComponent(PRODUCTS[tool].product) + '&key=' + encodeURIComponent(key))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var active = !!(j && j.active);
        try {
          localStorage.setItem(okKey(tool), JSON.stringify({ active: active, until: active ? Date.now() + 300000 : Date.now() + 300000 }));if(!active){try{localStorage.removeItem(licKey(tool))}catch(e){}}
        } catch (e) {}
        if (cb) cb(active ? 'premium' : 'free');
      })
      .catch(function () { if (cb) cb('free'); });
    return 'checking';
  }

  function active(tool) {
    // synchronous best-effort: premium if license present AND last server check passed
    var key = getLicense(tool);
    if (!key) return false;
    try {
      var c = JSON.parse(localStorage.getItem(okKey(tool)) || 'null');
      return !!(c && c.active && c.until > Date.now());
    } catch (e) { return false; }
  }

  function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
  }

  function postJSON(path, body) {
    return fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); });
  }

  // ---- Upgrade modal ----
  var modal = null;
  function ensureModal() {
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'ks-premium-modal';
    modal.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;align-items:center;justify-content:center;padding:1rem';
    modal.innerHTML =
      '<div style="background:#fff;border-radius:16px;max-width:420px;width:100%;padding:1.5rem;font-family:system-ui,sans-serif">' +
      '<h3 style="margin:0 0 .5rem" id="ks-pm-title">Premium</h3>' +
      '<p style="color:#555;font-size:.9rem" id="ks-pm-desc"></p>' +
      '<label style="display:block;font-size:.85rem;font-weight:600;margin-top:.8rem">Email for license &amp; receipt</label>' +
      '<input id="ks-pm-email" type="email" placeholder="you@example.com" style="width:100%;padding:.6rem;border:1px solid #ccc;border-radius:8px;margin-top:.3rem;box-sizing:border-box">' +
      '<div id="ks-pm-err" style="color:#b91c1c;font-size:.85rem;margin-top:.4rem;display:none"></div>' +
      '<button id="ks-pm-buy" style="width:100%;margin-top:1rem;padding:.8rem;background:#7c3aed;color:#fff;border:0;border-radius:8px;font-weight:700;cursor:pointer">Buy Premium</button>' +
      '<a id="ks-pm-recover" href="#" style="display:block;text-align:center;margin-top:.6rem;font-size:.8rem;color:#7c3aed">Recover a previous purchase</a>'+'<button id="ks-pm-close" style="width:100%;margin-top:.5rem;padding:.6rem;background:#f1f5f9;border:0;border-radius:8px;cursor:pointer">Maybe later</button>' +
      '</div>';
    document.body.appendChild(modal);
    modal.querySelector('#ks-pm-recover').onclick=function(e){e.preventDefault();var em=modal.querySelector('#ks-pm-email').value.trim();if(!em){modal.querySelector('#ks-pm-err').textContent='Enter your purchase email above first';modal.querySelector('#ks-pm-err').style.display='block';return}recover(currentTool,function(j){var er=modal.querySelector('#ks-pm-err');if(j&&j.ok){er.style.color='#059669';er.textContent=j.message||'If a purchase exists, a new key is on its way.';er.style.display='block'}else{er.textContent='Recovery failed — try again later';er.style.display='block'}})};modal.querySelector('#ks-pm-close').onclick = function () { modal.style.display = 'none'; };
    modal.addEventListener('click', function (e) { if (e.target === modal) modal.style.display = 'none'; });
    return modal;
  }

  var currentTool=null;
  function showUpgrade(tool, opts) {
    currentTool=tool;
    opts = opts || {};
    var p = PRODUCTS[tool];
    if (!p) return;
    var m = ensureModal();
    m.querySelector('#ks-pm-title').textContent = p.name + ' — ₹' + p.price;
    m.querySelector('#ks-pm-desc').textContent = opts.desc ||
      'Unlock Premium: ' + (opts.features || []).join(', ') + '.';
    m.querySelector('#ks-pm-err').style.display = 'none';
    m.style.display = 'flex';
    var emailInput = m.querySelector('#ks-pm-email');
    emailInput.value = '';
    var buyBtn = m.querySelector('#ks-pm-buy');
    buyBtn.disabled = false;
    buyBtn.onclick = function () {
      var email = emailInput.value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        var e = m.querySelector('#ks-pm-err');
        e.textContent = 'Enter a valid email — your license key is sent there.';
        e.style.display = 'block';
        return;
      }
      buyBtn.disabled = true;
      buyBtn.textContent = 'Creating order…';
      postJSON('/api/store/order', { slug: p.product, email: email, name: '', source_page: location.href })
        .then(function (j) {
          if (j.error) throw new Error(j.error);
          return loadScript('https://checkout.razorpay.com/v1/checkout.js').then(function () { return j; });
        })
        .then(function (j) {
          var rzp = new window.Razorpay({
            key: j.key,
            amount: j.order.amount,
            currency: 'INR',
            name: 'KarobarSaathi',
            description: p.name,
            order_id: j.order.id,
            prefill: { email: email },
            theme: { color: '#7c3aed' },
            handler: function (resp) {
              buyBtn.textContent = 'Verifying…';
              postJSON('/api/store/verify', {
                razorpay_order_id: resp.razorpay_order_id,
                razorpay_payment_id: resp.razorpay_payment_id,
                razorpay_signature: resp.razorpay_signature,
                slug: p.product,
                email: email
              }).then(function (v) {
                if (v && v.success) {
                  if (v.license) { setLicense(tool, v.license); try { localStorage.setItem(okKey(tool), JSON.stringify({ active: true, until: Date.now() + 300000 })); } catch (e) {} m.style.display = 'none'; if (opts.onUnlocked) opts.onUnlocked(); else location.reload(); } else { buyBtn.disabled = false; buyBtn.textContent = 'Buy Premium'; var e2 = m.querySelector('#ks-pm-err'); e2.style.color='#059669'; e2.textContent='Payment verified! Your license key is on its way to your email — use Recover purchase if it does not arrive.'; e2.style.display='block'; }
                  try { localStorage.setItem(okKey(tool), JSON.stringify({ active: true, until: Date.now() + 86400000 })); } catch (e) {}
                                  } else {
                  buyBtn.disabled = false;
                  buyBtn.textContent = 'Buy Premium';
                  var e = m.querySelector('#ks-pm-err');
                  e.textContent = 'Payment verification failed. If money was deducted it will be refunded automatically — contact support with your payment ID.';
                  e.style.display = 'block';
                }
              });
            },
            modal: { ondismiss: function () { buyBtn.disabled = false; buyBtn.textContent = 'Buy Premium'; } }
          });
          rzp.on('payment.failed', function () {
            buyBtn.disabled = false;
            buyBtn.textContent = 'Buy Premium';
            var e = m.querySelector('#ks-pm-err');
            e.textContent = 'Payment failed or was cancelled. No charge was confirmed.';
            e.style.display = 'block';
          });
          rzp.open();
        })
        .catch(function (err) {
          buyBtn.disabled = false;
          buyBtn.textContent = 'Buy Premium';
          var e = m.querySelector('#ks-pm-err');
          e.textContent = 'Could not start checkout: ' + (err.message || err) + '. Free features still work.';
          e.style.display = 'block';
        });
    };
  }

  // ---- Premium panel + activate ----
  function mount(tool, containerId, opts) {
    opts = opts || {};
    var p = PRODUCTS[tool];
    var el = document.getElementById(containerId || 'ks-premium');
    if (!p || !el) return;
    el.innerHTML =
      '<div style="border:1px solid #ddd;border-radius:12px;padding:1rem;background:#fff">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.5rem">' +
      '<div><strong>' + esc(p.name) + '</strong> <span style="color:#7c3aed;font-weight:700">₹' + p.price + '</span></div>' +
      '<div id="ks-prem-state" style="font-size:.85rem;color:#555">Checking…</div></div>' +
      '<div id="ks-prem-features" style="font-size:.85rem;color:#555;margin-top:.4rem"></div>' +
      '<div id="ks-prem-actions" style="margin-top:.7rem"></div></div>';
    var feats = opts.features || [];
    if (feats.length) el.querySelector('#ks-prem-features').innerHTML = 'Premium adds: ' + feats.map(esc).join(' · ');

    function render(state) {
      var st = el.querySelector('#ks-prem-state');
      var act = el.querySelector('#ks-prem-actions');
      if (state === 'premium') {
        st.textContent = 'Premium active ✓';
        st.style.color = '#059669';
        act.innerHTML = '<button id="ks-deactivate" style="padding:.5rem .9rem;border:1px solid #ccc;background:#fff;border-radius:8px;cursor:pointer;font-size:.85rem">Deactivate on this device</button>';
        setupRevalidate(tool,render);act.querySelector('#ks-deactivate').onclick = function () { clearLicense(tool); render('free'); if (opts.onChange) opts.onChange('free'); };
      } else if (state === 'checking') {
        st.textContent = 'Checking license…';
        act.innerHTML = '';
      } else {
        st.textContent = 'Free version';
        act.innerHTML = '<button id="ks-upgrade" style="padding:.6rem 1.2rem;background:#7c3aed;color:#fff;border:0;border-radius:8px;font-weight:700;cursor:pointer">Upgrade to Premium — ₹' + p.price + '</button>';
        act.querySelector('#ks-upgrade').onclick = function () { showUpgrade(tool, opts); };
      }
      if (opts.onChange) opts.onChange(state);
    }
    render(status(tool, function (s) { render(s); }));
    // also expose manual re-check
    el.querySelector('#ks-prem-state');
  }

  function recover(tool, email, cb) {
    var p = PRODUCTS[tool]; if (!p) return;
    fetch(API + '/api/tools/license/recover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ product: p.product, email: email }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (cb) cb(j); })
      .catch(function () { if (cb) cb({ ok: false }); });
  }

  var _revTimers={};
  function setupRevalidate(tool,render){
    if(_revTimers[tool])return;
    _revTimers[tool]=true;
    function revalidate(){
      var key=getLicense(tool); if(!key)return;
      fetch(API+'/api/tools/license?product='+encodeURIComponent(PRODUCTS[tool].product)+'&key='+encodeURIComponent(key))
        .then(function(r){return r.json()})
        .then(function(j){
          var active=!!(j&&j.active);
          try{localStorage.setItem(okKey(tool),JSON.stringify({active:active,until:Date.now()+300000}))}catch(e){}
          if(!active){clearLicense(tool);render('free')}
        }).catch(function(){});
    }
    window.addEventListener('focus',revalidate);
    setInterval(revalidate,300000); // every 5 min while tab open
  }

  window.KSPremium = {
    recover: recover,
    PRODUCTS: PRODUCTS,
    API: API,
    status: status,
    active: active,
    mount: mount,
    showUpgrade: showUpgrade,
    getLicense: getLicense,
    setLicense: setLicense,
    clearLicense: clearLicense
  };
})();
