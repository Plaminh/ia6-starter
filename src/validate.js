// R7, R9: the rules of the fields the desk sends.
import { CATEGORIES } from './data.js';
import { ApiError } from './errors.js';

const STATUSES = ['waiting', 'returned'];

// Each rule answers { value } (what to store) or { message } (why it is refused).
function text(min, max) {
  return (input) => {
    const value = typeof input === 'string' ? input.trim() : null;
    const length = value === null ? -1 : [...value].length;
    return length >= min && length <= max ? { value } : { message: `${min} to ${max} characters.` };
  };
}

function oneOf(values) {
  return (input) => (values.includes(input) ? { value: input } : { message: `One of: ${values.join(', ')}.` });
}

const NEW_ITEM_RULES = {
  title: text(3, 80),
  place: text(1, 60),
  category: oneOf(CATEGORIES),
};

const CHANGE_RULES = { ...NEW_ITEM_RULES, status: oneOf(STATUSES) };

// Checks every named field and reports all the invalid ones together.
function check(body, rules, names) {
  const values = {};
  const fields = {};
  for (const name of names) {
    const { value, message } = rules[name](body[name]);
    if (message) fields[name] = message;
    else values[name] = value;
  }
  if (Object.keys(fields).length > 0) throw new ApiError('VALIDATION', fields);
  return values;
}

// A request without a JSON object as its body has sent no field.
const asObject = (body) => (typeof body === 'object' && body !== null ? body : {});

// R7: all three fields are required. Other fields are ignored.
export function newItemFields(body) {
  return check(asObject(body), NEW_ITEM_RULES, Object.keys(NEW_ITEM_RULES));
}

// R9: only the fields that were sent are checked and changed.
export function changedFields(body) {
  const sent = asObject(body);
  return check(sent, CHANGE_RULES, Object.keys(CHANGE_RULES).filter((name) => Object.hasOwn(sent, name)));
}

// R4: no status at all, or exactly one of the two.
export function statusFilter(status) {
  if (status === undefined) return undefined;
  return check({ status }, CHANGE_RULES, ['status']).status;
}
