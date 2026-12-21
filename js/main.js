/* Proford Enterprise LLC - site scripts (no dependencies) */
(function () {
  'use strict';

  // ---- Where contact-form messages are delivered ----
  // To send to a different inbox (e.g. a Gmail address), change this one value
  // AND the action="" on the <form> in index.html.
  var FORM_EMAIL = 'info@profordusa.com';

  var header = document.querySelector('.site-header');
  var toggle = document.querySelector('.nav-toggle');
  var menu = document.getElementById('nav-menu');
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.getElementById('year').textContent = new Date().getFullYear();

  // ---- Sticky header style ----
  function onScrollHeader() {
    header.classList.toggle('scrolled', window.scrollY > 40);
  }
  onScrollHeader();

  // ---- Mobile menu ----
  function closeMenu() {
    menu.classList.remove('open');
    header.classList.remove('menu-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Open menu');
  }
  toggle.addEventListener('click', function () {
    var open = !menu.classList.contains('open');
    menu.classList.toggle('open', open);
    header.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  menu.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', closeMenu); });
  window.addEventListener('resize', function () { if (window.innerWidth > 880) closeMenu(); });

  // ---- Active nav link while scrolling ----
  var navLinks = Array.prototype.slice.call(menu.querySelectorAll('a[href^="#"]:not(.btn)'));
  var sections = navLinks.map(function (l) { return document.querySelector(l.getAttribute('href')); });
  function onScrollSpy() {
    var pos = window.scrollY + window.innerHeight * 0.35;
    var current = 0;
    sections.forEach(function (s, i) { if (s && s.offsetTop <= pos) current = i; });
    navLinks.forEach(function (l, i) { l.classList.toggle('active', i === current); });
  }

  // ---- Parallax ----
  var layers = Array.prototype.slice.call(document.querySelectorAll('.parallax-bg'));
  function onScrollParallax() {
    if (reduceMotion) return;
    var vh = window.innerHeight;
    layers.forEach(function (layer) {
      var section = layer.parentElement;
      var rect = section.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > vh) return;
      var speed = parseFloat(layer.getAttribute('data-speed')) || 0.3;
      // distance of section centre from viewport centre
      var offset = (rect.top + rect.height / 2 - vh / 2) * -speed;
      layer.style.transform = 'translate3d(0,' + offset.toFixed(1) + 'px,0)';
    });
  }

  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      onScrollHeader();
      onScrollSpy();
      onScrollParallax();
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  // ---- Reveal on scroll ----
  var reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add('in'); });
  }


  // ---- Service "Read more" modal and "Get a Free Quote" buttons ----
  var modal = document.getElementById('service-modal');
  var modalImg = modal.querySelector('.modal-img img');
  var modalTitle = document.getElementById('modal-title');
  var modalContent = modal.querySelector('.modal-content');
  var modalQuote = document.getElementById('modal-quote');
  var lastFocus = null;

  function openModal(card) {
    var img = card.querySelector('.service-img img');
    modalImg.src = img.getAttribute('src');
    modalImg.alt = img.alt;
    modalTitle.textContent = card.querySelector('h3').textContent;
    modalContent.innerHTML = card.querySelector('.service-more').innerHTML;
    modalQuote.setAttribute('data-service', card.querySelector('.quote-btn').getAttribute('data-service'));
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    modal.querySelector('.modal-close').focus();
  }
  function closeModal() {
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    if (lastFocus) lastFocus.focus();
  }
  document.querySelectorAll('.link-more').forEach(function (b) {
    b.addEventListener('click', function () { openModal(b.closest('.service-card')); });
  });
  modal.querySelectorAll('[data-close]').forEach(function (el) { el.addEventListener('click', closeModal); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

  document.querySelectorAll('.quote-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      var name = b.getAttribute('data-service');
      var select = document.getElementById('service');
      Array.prototype.forEach.call(select.options, function (o) { if (o.text === name) select.value = o.value || o.text; });
      closeModal();
      setTimeout(function () { document.getElementById('name').focus({ preventScroll: true }); }, 600);
    });
  });

  // ---- Contact form (FormSubmit, no backend needed) ----
  var form = document.getElementById('contact-form');
  var status = form.querySelector('.form-status');
  var button = form.querySelector('button[type="submit"]');

  function setStatus(msg, type) {
    status.textContent = msg;
    status.className = 'form-status' + (type ? ' ' + type : '');
  }

  function validate() {
    var ok = true;
    ['name', 'email', 'message'].forEach(function (id) {
      var input = form.querySelector('#' + id);
      var valid = input.value.trim() !== '' && (id !== 'email' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim()));
      input.parentElement.classList.toggle('invalid', !valid);
      if (!valid) ok = false;
    });
    return ok;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!validate()) {
      setStatus('Please fill in your name, a valid email and a short message.', 'err');
      return;
    }
    if (form.querySelector('.hp').value) return; // spam bot

    var data = new FormData(form);
    data.append('_replyto', form.querySelector('#email').value.trim());

    button.disabled = true;
    button.textContent = 'Sending...';
    setStatus('');

    fetch('https://formsubmit.co/ajax/' + FORM_EMAIL, {
      method: 'POST',
      headers: { 'Accept': 'application/json' },
      body: data
    })
      .then(function (res) { return res.json().then(function (j) { return { ok: res.ok, body: j }; }); })
      .then(function (r) {
        if (r.ok && (r.body.success === true || r.body.success === 'true')) {
          form.reset();
          setStatus('Thank you! Your request has been sent. We will be in touch shortly.', 'ok');
        } else {
          throw new Error(r.body && r.body.message ? r.body.message : 'Send failed');
        }
      })
      .catch(function () {
        setStatus('Sorry, the message could not be sent. Please call 305-746-5711 or 954-825-3900, or email ' + FORM_EMAIL + '.', 'err');
      })
      .then(function () {
        button.disabled = false;
        button.textContent = 'Send Request';
      });
  });
})();
