const low = require('lowdb');
const FileSync = require('lowdb/adapters/FileSync');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const adapter = new FileSync(path.join(__dirname, 'data.json'));
const db = low(adapter);

// Defaults
db.defaults({ users: [], customs: [] }).write();

// ====== USERS ======
function getUser(id) {
  return db.get('users').find({ id }).value() || null;
}

function upsertUser({ id, username, discriminator, avatar }) {
  const existing = db.get('users').find({ id }).value();
  if (existing) {
    db.get('users').find({ id }).assign({ username, discriminator, avatar }).write();
  } else {
    db.get('users').push({
      id,
      username,
      discriminator,
      avatar,
      grade: 'Mécanicien Apprenti',
      created_at: new Date().toISOString(),
    }).write();
  }
}

function updateUserGrade(grade, id) {
  db.get('users').find({ id }).assign({ grade }).write();
}

// ====== CUSTOMS ======
function insertCustom({ user_id, week_label, prix_marge, prix_usine, pourcentage, benefice_brut, gain, note }) {
  const entry = {
    id: uuidv4(),
    user_id,
    week_label,
    prix_marge,
    prix_usine,
    pourcentage,
    benefice_brut,
    gain,
    note: note || null,
    created_at: new Date().toISOString(),
  };
  db.get('customs').push(entry).write();
  return entry;
}

function getCustomsByWeek(user_id, week_label) {
  return db.get('customs')
    .filter({ user_id, week_label })
    .sortBy('created_at')
    .value();
}

function getWeeksList(user_id) {
  const all = db.get('customs').filter({ user_id }).value();
  const weeks = [...new Set(all.map(c => c.week_label))];
  return weeks.sort().reverse();
}

function deleteCustom(id, user_id) {
  db.get('customs').remove({ id, user_id }).write();
}

module.exports = {
  getUser,
  upsertUser,
  updateUserGrade,
  insertCustom,
  getCustomsByWeek,
  getWeeksList,
  deleteCustom,
};
