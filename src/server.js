// Starts the API. `DESK_KEY=<a long random value> npm start` → http://localhost:3001
// test/helpers.js starts this file with its own PORT, DESK_KEY and UPLOAD_DIR:
// keep reading all three from the environment.
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 3001;
const deskKey = process.env.DESK_KEY;
const uploadDir = process.env.UPLOAD_DIR || 'uploads';

// R1: without a desk key there is no server.
if (!deskKey) {
  console.error('DESK_KEY is missing or empty: set it to a long random value, then start again.');
  process.exit(1);
}

const app = createApp({ deskKey, uploadDir });
app.listen(port, (err) => {
  // Express 5 passes a listen error (the port is taken, for example) to this callback.
  if (err) {
    console.error(`Cannot listen on port ${port}: ${err.message}`);
    process.exit(1);
  }
  console.log(`Lost and found API on http://localhost:${port}`);
});
