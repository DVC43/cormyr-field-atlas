const suffix = '@atlas.invalid';

export function playerAccount(value) {
  const name = value.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_-]{2,31}$/.test(name)) {
    throw new Error('Use a username of 3–32 characters. Start with a letter and use letters, numbers, hyphens, or underscores.');
  }
  return name + suffix;
}

export function signInAccount(value) {
  const login = value.trim().toLowerCase();
  // Retain access for accounts registered before player usernames were introduced.
  return login.includes('@') ? login : playerAccount(login);
}

export function accountLabel(value) {
  return value?.endsWith(suffix) ? value.slice(0, -suffix.length) : value;
}
