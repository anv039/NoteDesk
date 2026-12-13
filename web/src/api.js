export async function request(path, token, method = 'GET', body, key) {
  const response = await fetch('/api/' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(key && { 'Idempotency-Key': key }),
      ...(token && { Authorization: 'Bearer ' + token }),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (response.status === 429) throw Error('Too many attempts. Wait a minute and try again.');
  if (response.status === 401) {
    throw Error(token ? 'Your session has expired. Sign out and sign in again.'
      : 'Check your username and password and try again.');
  }
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Request failed. Please try again.');
  return data;
}

export function errorMessage(error) {
  if (error instanceof TypeError) return 'Check your connection and try again.';
  if (error instanceof SyntaxError) return 'Unexpected server response. Please try again.';
  return error.message;
}
