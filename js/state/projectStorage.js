const STORAGE_KEY = 'codemusicstudio_saved_projects_v1';

const TITLE_FORMS = ['Ballad', 'March', 'Waltz', 'Symphony', 'Anthem', 'Serenade'];
const TITLE_ADJECTIVES = [
  'Angry',
  'Nervous',
  'Sad',
  'Excited',
  'Lazy',
  'Confused',
  'Cowardly',
  'Restless',
];
const TITLE_ANIMALS = [
  'Squid',
  'Hornet',
  'Chinchilla',
  'Skink',
  'Newt',
  'Emu',
  'Yak',
  'Wallaby',
  'Goose',
  'Geko',
  'Scorpion',
];

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function generateRandomTitle() {
  return `The ${pickRandom(TITLE_FORMS)} of the ${pickRandom(TITLE_ADJECTIVES)} ${pickRandom(TITLE_ANIMALS)}`;
}

export function listSavedProjects() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  } catch (err) {
    console.warn('Failed to read saved projects from localStorage:', err);
    return [];
  }
}

function writeSavedProjects(projects) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
}

export function saveProject(rawTitle, snapshot) {
  const trimmed = String(rawTitle ?? '').trim();
  const title = trimmed || generateRandomTitle();
  const entry = {
    id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title,
    savedAt: Date.now(),
    data: snapshot,
  };

  const projects = listSavedProjects();
  projects.unshift(entry);
  writeSavedProjects(projects);
  return entry;
}

export function getSavedProject(id) {
  return listSavedProjects().find((p) => p.id === id) || null;
}

export function deleteSavedProject(id) {
  const projects = listSavedProjects().filter((p) => p.id !== id);
  writeSavedProjects(projects);
}
