import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    // Supabase Auth UI ships its own React 18 dependency. Use the app's
    // React instance for its hooks as well as for the React DOM renderer.
    dedupe: ['react', 'react-dom'],
  },
});
