const form = document.getElementById('recipeForm');
const searchView = document.getElementById('searchView');
const resultsView = document.getElementById('resultsView');
const output = document.getElementById('output');
const pagination = document.getElementById('pagination');
const previous = document.getElementById('previousRecipe');
const next = document.getElementById('nextRecipe');
const modal = document.getElementById('modal');
let recipes = [];
let currentPage = 0;
let alternativeRequest = 0;

async function fetchJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Request failed');
  return response.json();
}

async function loadCategories() {
  try {
    const categories = await fetchJSON('/api/categories');
    if (!Array.isArray(categories)) throw new Error('Invalid categories');
    const select = document.getElementById('categoriesDropdown');
    categories.filter(category => category && category !== 'Any').forEach(category => {
      select.add(new Option(category, category));
    });
  } catch {
    const categoryHelp = document.getElementById('categoryHelp');
    categoryHelp.textContent = 'Cuisines unavailable. You can still search all cuisines.';
    categoryHelp.hidden = false;
  }
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function recipeLink(url, label) {
  try {
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol)) return null;
    const link = element('a', 'button secondary', label);
    link.href = parsed.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  } catch { return null; }
}

function renderRecipe() {
  output.replaceChildren();
  pagination.hidden = recipes.length === 0;
  if (!recipes.length) {
    const empty = element('div', 'empty-state');
    empty.append(element('h2', '', 'No recipes just yet.'), element('p', '', 'Try fewer minimum matches, another ingredient, or any cuisine.'));
    output.append(empty);
    return;
  }
  const recipe = recipes[currentPage];
  const card = element('article', 'recipe-card');
  card.setAttribute('aria-labelledby', 'recipeTitle');
  const header = element('div', 'recipe-header');
  const title = element('h2', '', recipe.name || 'Untitled recipe');
  title.id = 'recipeTitle';
  title.tabIndex = -1;
  header.append(element('span', 'recipe-category', recipe.category || 'Recipe'), title);
  const body = element('div', 'recipe-body');
  body.append(element('h3', '', 'What you’ll need'), element('p', 'recipe-hint', 'Click an ingredient to see substitutions.'));
  const list = element('ul', 'ingredient-list');
  (recipe.ingredients || []).forEach((ingredient, index) => {
    if (!ingredient) return;
    const item = element('li');
    const button = element('button', 'ingredient-button', ingredient);
    button.type = 'button';
    button.setAttribute('aria-label', 'Find substitutions for ' + ingredient);
    const measurement = [recipe.measurement_amounts?.[index], recipe.measurements?.[index]].filter(value => value != null && value !== '').join(' ');
    if (measurement) button.append(element('span', '', measurement));
    button.addEventListener('click', () => showAlternatives(ingredient));
    item.append(button);
    list.append(item);
  });
  body.append(list);
  const links = element('div', 'recipe-links');
  for (const [url, label] of [[recipe.source, 'View full recipe ↗'], [recipe.youtube, 'Watch on YouTube ↗']]) {
    const link = recipeLink(url, label);
    if (link) links.append(link);
  }
  if (links.childElementCount) body.append(links);
  card.append(header, body);
  output.append(card);
  previous.disabled = currentPage === 0;
  next.disabled = currentPage === recipes.length - 1;
  document.getElementById('pageCount').textContent = 'Recipe ' + (currentPage + 1) + ' of ' + recipes.length;
}

function changePage(offset) {
  const page = currentPage + offset;
  if (page < 0 || page >= recipes.length) return;
  currentPage = page;
  renderRecipe();
  document.getElementById('recipeTitle').focus({ preventScroll: true });
  output.scrollIntoView({ block: 'start' });
}
previous.addEventListener('click', () => changePage(-1));
next.addEventListener('click', () => changePage(1));

form.addEventListener('submit', async event => {
  event.preventDefault();
  const error = document.getElementById('formError');
  const submit = document.getElementById('recipessubmit');
  error.hidden = true;
  const ingredients = document.getElementById('ingredients').value.split(',').map(value => value.trim()).filter(Boolean);
  if (!ingredients.length) {
    error.textContent = 'Add at least one ingredient to get started.';
    error.hidden = false;
    document.getElementById('ingredients').focus();
    return;
  }
  const matches = Number(document.getElementById('numb').value);
  if (matches > ingredients.length) {
    error.textContent = 'Minimum matches cannot exceed the number of ingredients you entered.';
    error.hidden = false;
    document.getElementById('numb').focus();
    return;
  }
  submit.disabled = true;
  submit.textContent = 'Finding recipes…';
  form.setAttribute('aria-busy', 'true');
  try {
    const query = new URLSearchParams({ ingredients: ingredients.join(', '), category: document.getElementById('categoriesDropdown').value, numb: String(matches) });
    const data = await fetchJSON('/api/recipes?' + query);
    if (!Array.isArray(data.recipes)) throw new Error('Invalid recipes');
    recipes = data.recipes;
    currentPage = 0;
    renderRecipe();
    document.getElementById('resultsTitle').textContent = recipes.length + (recipes.length === 1 ? ' recipe found' : ' recipes found');
    searchView.hidden = true;
    resultsView.hidden = false;
    document.getElementById('resultsTitle').focus();
  } catch {
    error.textContent = 'We couldn’t load recipes. Please try again in a moment.';
    error.hidden = false;
  } finally {
    submit.disabled = false;
    submit.replaceChildren(document.createTextNode('Find recipes '), element('span', '', '→'));
    form.removeAttribute('aria-busy');
  }
});

document.getElementById('recipesreturn').addEventListener('click', () => {
  resultsView.hidden = true;
  searchView.hidden = false;
  document.getElementById('ingredients').focus();
});

async function showAlternatives(ingredient) {
  const request = ++alternativeRequest;
  document.getElementById('modal-header').textContent = 'Alternatives for ' + ingredient;
  const status = document.getElementById('modalStatus');
  const list = document.getElementById('modal-ul');
  list.replaceChildren();
  status.textContent = 'Looking for substitutions…';
  modal.showModal();
  try {
    const data = await fetchJSON('/api/alternatives?' + new URLSearchParams({ ingredient }));
    if (request !== alternativeRequest || !modal.open) return;
    // Local Flask returns database rows; the Supabase endpoint wraps a string list.
    const rows = Array.isArray(data) ? data : data?.alternatives;
    if (!Array.isArray(rows)) throw new Error('Invalid alternatives');
    const alternatives = rows.map(row => Array.isArray(row) && row.length === 1 ? row[0] : row);
    if (!alternatives.every(value => typeof value === 'string')) throw new Error('Invalid alternatives');
    const suggestions = alternatives.map(value => value.trim()).filter(Boolean);
    status.textContent = suggestions.length ? 'Try one of these ingredients:' : 'No substitutions found for this ingredient.';
    suggestions.forEach(value => list.append(element('li', '', value)));
  } catch {
    if (request === alternativeRequest && modal.open) status.textContent = 'We couldn’t load substitutions. Please try again.';
  }
}
document.getElementById('closeModal').addEventListener('click', () => modal.close());
modal.addEventListener('click', event => { if (event.target === modal) { const rect = modal.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) modal.close(); } });
loadCategories();
