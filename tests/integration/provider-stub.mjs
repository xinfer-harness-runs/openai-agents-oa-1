// Installed only in the test child process through Node's --import flag.
const localFetch = globalThis.fetch
globalThis.fetch = (url, options) => {
  if (
    String(url) === 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
  ) {
    return Promise.resolve(
      Response.json({
        success:
          options.body.get('response') === 'widget-proof' &&
          options.body.get('secret') === 'local-secret',
      }),
    )
  }
  return localFetch(url, options)
}
