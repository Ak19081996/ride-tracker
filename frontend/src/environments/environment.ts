// Production build. Set apiUrl to your backend URL when the frontend and backend
// are hosted on different domains, e.g. 'https://ride-tracker-api.onrender.com'.
// Leave it empty when the backend serves the frontend from the same domain.
export const environment = {
  mode: 'server' as 'server' | 'claude',
  apiUrl: '',
};
