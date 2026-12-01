// R2: the one error shape, and the status that goes with each code.
const STATUS_OF = {
  VALIDATION: 400,
  INVALID_JSON: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  TOO_LARGE: 413,
  INTERNAL: 500,
};

const MESSAGE_OF = {
  VALIDATION: 'Some fields are not valid.',
  INVALID_JSON: 'The body is not valid JSON.',
  UNAUTHORIZED: 'The desk key is missing or wrong.',
  NOT_FOUND: 'Not found.',
  TOO_LARGE: 'The request is too large.',
  INTERNAL: 'Something went wrong on the server.',
};

export class ApiError extends Error {
  // `fields` is given with VALIDATION only.
  constructor(code, fields) {
    super(MESSAGE_OF[code]);
    this.code = code;
    this.fields = fields;
  }
}

// Turns what Express, its body parser or our own code threw into an ApiError.
function toApiError(err) {
  if (err instanceof ApiError) return err;
  if (err.type === 'entity.too.large') return new ApiError('TOO_LARGE');
  // A path that cannot be decoded names nothing.
  if (err instanceof URIError) return new ApiError('NOT_FOUND');
  // Any other body the JSON parser could not read (its charset or encoding, for example).
  if (typeof err.type === 'string' && err.status >= 400 && err.status < 500) return new ApiError('INVALID_JSON');
  console.error(err);
  return new ApiError('INTERNAL');
}

// R13: every error is answered here, never with Express's HTML page.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    next(err);
    return;
  }
  const { code, message, fields } = toApiError(err);
  res.status(STATUS_OF[code]).json({ error: { code, message, ...(fields && { fields }) } });
}
