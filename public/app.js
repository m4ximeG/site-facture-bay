/* ============================
   MÉCANO TRACKER – app.js
   ============================ */

const GRADES = {
  'Mécanicien Apprenti': 30,
  'Mécanicien Novice': 40,
  'Mécanicien Confirmé': 45,
  'Mécanicien Expérimenté': 50,
  'Chef de Travail': 60,
};

let currentUser = null;
let currentWeek = null;

// ============================
// INIT
// ============================
async function init() {
  const res = await fetch('/api/me');
  const data = await res.json();

  if (!data.authenticated) {
    show('login-screen');
    return;
  }

  currentUser = data.user;
  show('dashboard');
  renderUser();
  await loadWeeks();
  setupForm();
  setupGradeSelector();
}

// ============================
// UI HELPERS
// ============================
function show(id) {
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('dashboard').classList.add('hidden');
  document.getElementById(id).classList.remove('hidden');
}

function fmt(val) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(val);
}

function fmtDate(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' })
    + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function weekToDisplay(label) {
  // "2026-W15" → "Semaine 15 · 2026"
  const [year, week] = label.split('-W');
  // Calcul du lundi de la semaine
  const d = new Date(parseInt(year), 0, 1 + (parseInt(week) - 1) * 7);
  const day = d.getDay();
  const diff = (day <= 4 ? 1 - day : 8 - day);
  d.setDate(d.getDate() + diff);
  const monday = d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
  d.setDate(d.getDate() + 6);
  const sunday = d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
  return `Semaine ${week} · ${year}  (${monday} – ${sunday})`;
}

function toast(msg, type = 'success') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast ${type}`;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 3200);
}

// ============================
// RENDER USER
// ============================
function renderUser() {
  const { username, avatar, id, grade } = currentUser;
  const avatarUrl = avatar
    ? `https://cdn.discordapp.com/avatars/${id}/${avatar}.png?size=64`
    : `https://cdn.discordapp.com/embed/avatars/0.png`;
  document.getElementById('user-avatar').src = avatarUrl;
  document.getElementById('user-name').textContent = username;
  document.getElementById('user-grade').textContent = grade || 'Mécanicien Apprenti';

  // Sync select
  const sel = document.getElementById('grade-select');
  if (grade && sel.querySelector(`option[value="${grade}"]`)) {
    sel.value = grade;
  }
  // Sync %
  const pct = GRADES[grade] || 30;
  document.getElementById('pourcentage').value = pct;
  updatePreview();
}

// ============================
// GRADE CHANGE
// ============================
function setupGradeSelector() {
  const sel = document.getElementById('grade-select');
  sel.addEventListener('change', async () => {
    const grade = sel.value;
    document.getElementById('user-grade').textContent = grade;
    // Auto-fill %
    document.getElementById('pourcentage').value = GRADES[grade] || '';
    updatePreview();
    // Save
    await fetch('/api/me/grade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grade }),
    });
  });
}

// ============================
// LOGOUT
// ============================
document.getElementById('logout-btn').addEventListener('click', () => {
  window.location.href = '/auth/logout';
});

// ============================
// FORM + PREVIEW
// ============================
function setupForm() {
  const inputs = ['prix-marge', 'prix-usine', 'pourcentage'];
  inputs.forEach(id => document.getElementById(id).addEventListener('input', updatePreview));
  document.getElementById('custom-form').addEventListener('submit', submitCustom);
}

function parsePrice(val) {
  if (!val) return NaN;
  const clean = val.replace(/[\s\u202F\u00A0$€]/g, '').replace(',', '.');
  return parseFloat(clean);
}

function updatePreview() {
  const marge = parsePrice(document.getElementById('prix-marge').value);
  const usine = parsePrice(document.getElementById('prix-usine').value);
  const pct = parsePrice(document.getElementById('pourcentage').value);

  if (!isNaN(marge) && !isNaN(usine) && !isNaN(pct)) {
    const brut = marge - usine;
    const gain = brut * (pct / 100);
    document.getElementById('preview-brut').textContent = fmt(brut);
    document.getElementById('preview-gain').textContent = fmt(gain);
  } else {
    document.getElementById('preview-brut').textContent = '—';
    document.getElementById('preview-gain').textContent = '—';
  }
}

async function submitCustom(e) {
  e.preventDefault();
  const btn = document.getElementById('submit-btn');
  btn.disabled = true;
  btn.textContent = 'Enregistrement…';

  const body = {
    prix_marge: parsePrice(document.getElementById('prix-marge').value),
    prix_usine: parsePrice(document.getElementById('prix-usine').value),
    pourcentage: parsePrice(document.getElementById('pourcentage').value),
    note: document.getElementById('note').value.trim() || null,
  };

  try {
    const res = await fetch('/api/customs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Erreur');

    toast(`✅ Custom enregistrée ! Gain : ${fmt(data.gain)}`);

    // Reset form
    document.getElementById('custom-form').reset();
    const grade = document.getElementById('grade-select').value;
    document.getElementById('pourcentage').value = GRADES[grade] || '';
    updatePreview();

    // Recharger la semaine courante
    await loadWeeks(data.week_label);

  } catch (err) {
    toast('❌ ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Enregistrer la custom';
  }
}

// ============================
// WEEKS
// ============================
async function loadWeeks(selectWeek = null) {
  const res = await fetch('/api/weeks');
  const weeks = await res.json();

  const sel = document.getElementById('week-select');
  const prev = selectWeek || sel.value;

  sel.innerHTML = '<option value="">— Sélectionner une semaine —</option>';
  weeks.forEach(w => {
    const opt = document.createElement('option');
    opt.value = w;
    opt.textContent = weekToDisplay(w);
    sel.appendChild(opt);
  });

  if (prev && weeks.includes(prev)) {
    sel.value = prev;
    await loadWeekData(prev);
  } else if (weeks.length > 0 && !sel.value) {
    sel.value = weeks[0];
    await loadWeekData(weeks[0]);
  }

  sel.onchange = async () => {
    currentWeek = sel.value;
    if (currentWeek) await loadWeekData(currentWeek);
    else clearWeekView();
  };
}

async function loadWeekData(week) {
  currentWeek = week;
  const res = await fetch(`/api/customs/${encodeURIComponent(week)}`);
  const customs = await res.json();
  renderTable(customs);
}

function clearWeekView() {
  document.getElementById('week-stats').style.display = 'none';
  document.getElementById('table-wrapper').style.display = 'none';
  document.getElementById('table-empty').style.display = 'none';
  document.getElementById('table-placeholder').style.display = 'flex';
}

// ============================
// TABLE
// ============================
function renderTable(customs) {
  document.getElementById('table-placeholder').style.display = 'none';

  const tbody = document.getElementById('customs-tbody');
  tbody.innerHTML = '';

  if (customs.length === 0) {
    document.getElementById('week-stats').style.display = 'none';
    document.getElementById('table-wrapper').style.display = 'none';
    document.getElementById('table-empty').style.display = 'flex';
    return;
  }

  document.getElementById('table-empty').style.display = 'none';
  document.getElementById('week-stats').style.display = 'flex';
  document.getElementById('table-wrapper').style.display = 'block';

  let totalBrut = 0, totalGain = 0;

  customs.forEach((c, i) => {
    totalBrut += c.benefice_brut;
    totalGain += c.gain;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${fmtDate(c.created_at)}</td>
      <td>${c.note ? `<span class="text-note">${escHtml(c.note)}</span>` : '<span class="text-muted">—</span>'}</td>
      <td class="text-right">${fmt(c.prix_marge)}</td>
      <td class="text-right">${fmt(c.prix_usine)}</td>
      <td class="text-right">${fmt(c.benefice_brut)}</td>
      <td class="text-center" style="color:var(--text-muted)">${c.pourcentage}%</td>
      <td class="text-right cell-gain">${fmt(c.gain)}</td>
      <td class="text-right">
        <button class="btn-delete" data-id="${c.id}">Supprimer</button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  // Stats
  document.getElementById('stat-count').textContent = customs.length;
  document.getElementById('stat-brut').textContent = fmt(totalBrut);
  document.getElementById('stat-total').textContent = fmt(totalGain);

  // Boutons supprimer
  tbody.querySelectorAll('.btn-delete').forEach(btn => {
    btn.addEventListener('click', () => deleteCustom(btn.dataset.id));
  });
}

async function deleteCustom(id) {
  if (!confirm('Supprimer cette custom ?')) return;
  await fetch(`/api/customs/${id}`, { method: 'DELETE' });
  toast('🗑 Custom supprimée', 'error');
  await loadWeekData(currentWeek);
}

// ============================
// UTILS
// ============================
function escHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ============================
// START
// ============================
init();
