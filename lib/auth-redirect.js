function getAuthRedirectUrl(req, path, envName) {
  const configuredUrl = process.env[envName];
  if (configuredUrl) {
    const url = new URL(configuredUrl);
    const isLocalHttp = url.protocol === 'http:' &&
      (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    if (url.protocol !== 'https:' && !isLocalHttp) {
      throw new Error(`${envName} must use HTTPS outside localhost`);
    }
    return url.toString();
  }

  const origin = req.headers && req.headers.origin;
  const isLocalOrigin = typeof origin === 'string' &&
    /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin);
  if (isLocalOrigin || origin === 'https://swifttrades.broker' || origin === 'https://www.swifttrades.broker') {
    return `${origin}/${path}`;
  }
  return `https://www.swifttrades.broker/${path}`;
}

module.exports = { getAuthRedirectUrl };
