const fs = require('fs');
const path = require('path');
const config = require('./config');

const itemsPath = path.join(config.dataDir, 'admin_items.json');

function ensureFile() {
  if (!fs.existsSync(config.dataDir)) fs.mkdirSync(config.dataDir, { recursive: true });
  if (!fs.existsSync(itemsPath)) fs.writeFileSync(itemsPath, JSON.stringify({ items: [] }, null, 2));
}

function read() {
  ensureFile();
  return JSON.parse(fs.readFileSync(itemsPath, 'utf-8'));
}

function write(obj) {
  fs.writeFileSync(itemsPath, JSON.stringify(obj, null, 2));
}

function getItems({ category } = {}) {
  const current = read();
  let items = current.items || [];
  if (category) {
    const cat = String(category).toLowerCase();
    items = items.filter(i => String(i.category || '').toLowerCase() === cat);
  }
  return items;
}

function addItem(item) {
  const current = read();
  current.items = current.items || [];
  const id = String(Date.now());
  const newItem = {
    id,
    title: String(item.title || 'Untitled'),
    category: String(item.category || 'general'),
    body: String(item.body || ''),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
    meta: item.meta || {}
  };
  current.items.push(newItem);
  write(current);
  return newItem;
}

function updateItem(id, patch) {
  const current = read();
  current.items = current.items || [];
  const idx = current.items.findIndex(i => String(i.id) === String(id));
  if (idx < 0) return null;
  const item = current.items[idx];
  const updated = {
    ...item,
    ...(patch.title !== undefined ? { title: String(patch.title) } : {}),
    ...(patch.category !== undefined ? { category: String(patch.category) } : {}),
    ...(patch.body !== undefined ? { body: String(patch.body) } : {}),
    ...(patch.tags !== undefined ? { tags: Array.isArray(patch.tags) ? patch.tags.map(String) : item.tags } : {}),
    ...(patch.meta !== undefined ? { meta: patch.meta || {} } : {}),
    updatedAt: new Date().toISOString(),
  };
  current.items[idx] = updated;
  write(current);
  return updated;
}

function deleteItem(id) {
  const current = read();
  const before = current.items || [];
  const after = before.filter(i => String(i.id) !== String(id));
  const deleted = before.length !== after.length;
  current.items = after;
  write(current);
  return deleted;
}

module.exports = { getItems, addItem, updateItem, deleteItem, ensureFile };