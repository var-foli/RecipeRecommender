const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const express = require('express');

require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3500;
// Vercel preview/production use Supabase; npm start and vercel dev use Flask.
const useSupabase = process.env.VERCEL === '1' && process.env.VERCEL_ENV !== 'development';
let supabase;

function getSupabase() {
  if (!supabase) {
    const { SUPABASE_URL, SUPABASE_KEY } = process.env;
    if (!SUPABASE_URL || !SUPABASE_KEY) {
      throw new Error('Set SUPABASE_URL and SUPABASE_KEY in the Vercel project environment variables.');
    }
    supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
  }
  return supabase;
}

async function callSupabase(name, parameters = {}) {
  const { data, error } = await getSupabase().schema('recipes').rpc(name, parameters);
  if (error) throw new Error(error.message || 'Supabase query failed');
  return data;
}

async function callFlask(endpoint, parameters = {}) {
  const url = new URL(endpoint, 'http://localhost:5000');
  url.search = new URLSearchParams(parameters).toString();
  const response = await fetch(url);
  if (!response.ok) throw new Error('Flask API returned HTTP ' + response.status);
  return response.json();
}

app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'page1.html'));
});

app.get('/api/recipes', async (req, res) => {
  const { ingredients, category = 'Any', numb } = req.query;
  const number = Number(numb);
  if (typeof ingredients !== 'string' || !ingredients.trim() ||
      typeof category !== 'string' || typeof numb !== 'string' ||
      !Number.isInteger(number) || number < 1) {
    return res.status(400).json({ error: 'Provide ingredients, a cuisine, and a positive integer minimum match count.' });
  }
  const ingredientList = ingredients.split(',').map(value => value.trim()).filter(Boolean);
  if (!ingredientList.length) {
    return res.status(400).json({ error: 'Provide at least one ingredient.' });
  }
  try {
    if (!useSupabase) {
      const data = await callFlask('/api/db', { ingredients: ingredientList.join(', '), category, numb });
      return res.json(data);
    }
    const parameters = { ingredients: ingredientList, number };
    const name = category === 'Any' ? 'getanymatchingrecipes' : 'getmatchingrecipes';
    if (category !== 'Any') parameters.input_category = category;
    const data = await callSupabase(name, parameters);
    res.json({ recipes: data || [] });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/categories', async (req, res) => {
  try {
    const data = useSupabase
      ? await callSupabase('getcategories')
      : await callFlask('/api/categories');
    res.json(data || []);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/alternatives', async (req, res) => {
  const { ingredient } = req.query;
  if (typeof ingredient !== 'string' || !ingredient.trim()) {
    return res.status(400).json({ error: 'Provide an ingredient.' });
  }
  try {
    if (!useSupabase) {
      const data = await callFlask('/api/alternatives', { ingredient });
      return res.json(data);
    }
    const data = await callSupabase('getaltingredients', { searchingredient: ingredient });
    res.json({ alternatives: (data || []).map(row => row.alt_ingredient) });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Export the Express handler for Vercel; bind a port when started locally.
module.exports = app;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log('Server running on port ' + PORT + ' using ' + (useSupabase ? 'Supabase' : 'Flask'));
  });
}
