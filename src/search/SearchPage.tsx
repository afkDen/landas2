import { Navigate } from 'react-router';

/** /search: search lives on the map home now; old links and bookmarks still arrive in the open field. */
export function Component() {
  return <Navigate to="/?find=1" replace />;
}
