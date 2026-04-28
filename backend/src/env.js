import dotenv from 'dotenv';

// In ESM, module imports are evaluated before the rest of the entry file runs.
// Loading env vars in a dedicated module avoids "env not loaded yet" issues
// when other modules (like db.js) read process.env at import time.
dotenv.config();

