// The items, in memory: every start begins with the seed items (R1).
import { SEED_ITEMS } from './data.js';
import { ApiError } from './errors.js';

export function createItemStore() {
  // Newest first (R4). SEED_ITEMS is in the order the items were added.
  const items = SEED_ITEMS.map((item) => ({ ...item })).reverse();
  // R8: the counter only goes up, so an id is never given twice.
  let lastNumber = items.length;

  return {
    list: (status) => (status ? items.filter((item) => item.status === status) : items),

    // The item with this id, or 404 (R5).
    get(id) {
      const item = items.find((candidate) => candidate.id === id);
      if (!item) throw new ApiError('NOT_FOUND');
      return item;
    },

    findByPhoto: (photo) => items.find((item) => item.photo === photo),

    add({ title, place, category }) {
      lastNumber += 1;
      const item = {
        id: `i${lastNumber}`,
        title,
        place,
        category,
        status: 'waiting',
        photo: null,
        createdAt: new Date().toISOString(),
      };
      items.unshift(item);
      return item;
    },

    remove(item) {
      items.splice(items.indexOf(item), 1);
    },
  };
}
