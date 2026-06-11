import * as path from 'path';
import * as dotenv from 'dotenv';
import { session } from './helpers/session';

dotenv.config({ path: path.resolve(__dirname, '../.env.test') });

jest.setTimeout(60000);

// Fail fast with a readable message if the suite is misconfigured.
beforeAll(() => {
  if (!session.hasJwt()) {
    throw new Error(
      'No JWT_TOKEN in qa/.env.test. Paste a fresh JWT (tokens live ~2h) before running.'
    );
  }
});

// Revoke any API keys this run minted.
afterAll(async () => {
  await session.cleanup();
});
