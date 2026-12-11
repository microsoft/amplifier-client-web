const fields = ['clientMetadataUrl', 'issuer', 'clientId', 'clientSecretEnv'];
const clean = value => Object.fromEntries(fields.filter(key => value?.[key]).map(key => [key, value[key]]));
const same = (a, b) => fields.every(key => (a?.[key] || '') === (b?.[key] || ''));

export function oauthEditor(server) {
  const oauth = clean(server?.oauth);
  return {
    oauth,
    initialOauth: oauth,
    oauthMode: oauth.clientMetadataUrl ? 'url' : oauth.clientId ? 'registered' : server?.auth === 'oauth' ? 'keep' : '',
  };
}

function address(value, label, metadata = false) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`${label} must be a complete URL.`); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.hash || url.search ||
      url.protocol !== 'https:' && (metadata || url.protocol !== 'http:' || !loopback)) {
    throw new Error(`${label} must use HTTPS${metadata ? '' : ' (HTTP is allowed on localhost)'} without credentials, a query or a fragment.`);
  }
}

// Undefined deliberately means "preserve", not an empty registration. The host
// owns credentials; this editor carries only public identity and an env NAME.
export function collectOauth(connection) {
  if (connection.transport === 'stdio' || connection.auth !== 'oauth') return undefined;
  // A retained editor created by an older client has no registration fields.
  if (connection.id && connection.oauthMode === undefined) return undefined;
  if (connection.oauthMode === 'keep') return undefined;
  if (connection.oauthMode === 'clear') return {};
  const values = connection.oauth || {};
  let oauth;
  if (connection.oauthMode === 'url') {
    oauth = {clientMetadataUrl: (values.clientMetadataUrl || '').trim()};
    if (!oauth.clientMetadataUrl) throw new Error('Enter the sign-in setup URL from your tool provider.');
    address(oauth.clientMetadataUrl, 'Sign-in setup URL', true);
  } else if (connection.oauthMode === 'registered') {
    oauth = {issuer: (values.issuer || '').trim(), clientId: (values.clientId || '').trim()};
    if (!oauth.issuer || !oauth.clientId) throw new Error('Enter both the authorization server URL and client ID from your tool provider.');
    address(oauth.issuer, 'Authorization server URL');
    const env = (values.clientSecretEnv || '').trim();
    if (env) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(env)) throw new Error('Enter a secret environment variable name, never the secret value.');
      oauth.clientSecretEnv = env;
    }
  } else {
    throw new Error('Choose a sign-in setup URL or a registered client from your tool provider.');
  }
  if (Object.values(oauth).some(value => /\s/.test(value))) throw new Error('Sign-in setup values cannot contain spaces or line breaks.');
  return same(oauth, connection.initialOauth) ? undefined : oauth;
}