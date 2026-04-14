require('dotenv').config();
const express = require('express');
const session = require('express-session');
const passport = require('passport');
const DiscordStrategy = require('passport-discord').Strategy;
const path = require('path');
const FileStore = require('session-file-store')(session);
const { getUser, upsertUser, updateUserGrade, insertCustom, getCustomsByWeek, getWeeksList, deleteCustom } = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// ===== PASSPORT DISCORD =====
passport.use(new DiscordStrategy({
  clientID: process.env.DISCORD_CLIENT_ID,
  clientSecret: process.env.DISCORD_CLIENT_SECRET,
  callbackURL: process.env.DISCORD_CALLBACK_URL,
  scope: ['identify'],
}, (accessToken, refreshToken, profile, done) => {
  try {
    upsertUser({
      id: profile.id,
      username: profile.username,
      discriminator: profile.discriminator || '0',
      avatar: profile.avatar || null,
    });
    const user = getUser(profile.id);
    return done(null, user);
  } catch (err) {
    return done(err);
  }
}));

passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser((id, done) => {
  const user = getUser(id);
  done(null, user || false);
});

// ===== MIDDLEWARE =====
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  store: new FileStore({ path: path.join(__dirname, 'sessions'), ttl: 604800, retries: 1 }),
  secret: process.env.SESSION_SECRET || 'super_secret_dev',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 }, // 7 jours
}));
app.use(passport.initialize());
app.use(passport.session());
app.use(express.static(path.join(__dirname, 'public')));

// ===== AUTH MIDDLEWARE =====
function requireAuth(req, res, next) {
  if (req.isAuthenticated()) return next();
  res.status(401).json({ error: 'Non authentifié' });
}

// ===== ROUTES AUTH =====
app.get('/auth/discord', passport.authenticate('discord'));

app.get('/auth/discord/callback',
  passport.authenticate('discord', { failureRedirect: '/?error=auth' }),
  (req, res) => res.redirect('/')
);

app.get('/auth/logout', (req, res) => {
  req.logout(() => res.redirect('/'));
});

// ===== ROUTES API =====

// Infos utilisateur connecté
app.get('/api/me', (req, res) => {
  if (!req.isAuthenticated()) return res.json({ authenticated: false });
  res.json({ authenticated: true, user: req.user });
});

// Mettre à jour le grade
app.post('/api/me/grade', requireAuth, (req, res) => {
  const { grade } = req.body;
  const grades = ['Mécanicien Apprenti', 'Mécanicien Novice', 'Mécanicien Confirmé', 'Mécanicien Expérimenté', 'Chef de Travail'];
  if (!grades.includes(grade)) return res.status(400).json({ error: 'Grade invalide' });
  updateUserGrade(grade, req.user.id);
  res.json({ success: true });
});

// Ajouter une custom
app.post('/api/customs', requireAuth, (req, res) => {
  const { prix_marge, prix_usine, pourcentage, note } = req.body;

  if (prix_marge == null || prix_usine == null || pourcentage == null) {
    return res.status(400).json({ error: 'Champs manquants' });
  }

  const marge = parseFloat(prix_marge);
  const usine = parseFloat(prix_usine);
  const pct = parseFloat(pourcentage);

  if (isNaN(marge) || isNaN(usine) || isNaN(pct)) {
    return res.status(400).json({ error: 'Valeurs invalides' });
  }

  const benefice_brut = marge - usine;
  const gain = benefice_brut * (pct / 100);

  // Semaine courante : ex "2026-W15"
  const now = new Date();
  const week_label = getWeekLabel(now);

  insertCustom({
    user_id: req.user.id,
    week_label,
    prix_marge: marge,
    prix_usine: usine,
    pourcentage: pct,
    benefice_brut,
    gain,
    note: note || null,
  });

  res.json({ success: true, gain, benefice_brut, week_label });
});

// Liste des semaines
app.get('/api/weeks', requireAuth, (req, res) => {
  const weeks = getWeeksList(req.user.id);
  res.json(weeks);
});

// Customs d'une semaine
app.get('/api/customs/:week', requireAuth, (req, res) => {
  const customs = getCustomsByWeek(req.user.id, req.params.week);
  res.json(customs);
});

// Supprimer une custom
app.delete('/api/customs/:id', requireAuth, (req, res) => {
  deleteCustom(req.params.id, req.user.id);
  res.json({ success: true });
});

// ===== HELPER SEMAINE =====
function getWeekLabel(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

// ===== DÉMARRAGE =====
app.listen(PORT, () => {
  console.log(`✅ Serveur démarré sur http://localhost:${PORT}`);
});
