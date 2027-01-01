import { findSessionUser } from '../repositories/user.repo.js';
import { parseCookies } from './cookies.js';

export function getAuthenticatedUser(req, { db, cookieName, now = Date.now() }) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[cookieName];
  return findSessionUser(db, rawToken, now);
}
