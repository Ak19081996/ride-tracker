// claude.ai hosted build (`npm run build:claude`): no Java backend.
// Claude handles sign-in, and trips are saved in the artifact's own storage.
export const environment = {
  mode: 'claude' as 'server' | 'claude',
  apiUrl: '',
};
