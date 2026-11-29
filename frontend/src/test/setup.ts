import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { quoteStore } from '../lib/market';

// Unmount what each test rendered and empty the shared store, so tests
// cannot affect one another.
afterEach(() => {
  cleanup();
  quoteStore.reset();
  window.localStorage.clear();
});
