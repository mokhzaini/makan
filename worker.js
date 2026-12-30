// The app itself is plain files in site/. This only starts the nightly rebuild.
export default {
  async scheduled(event, env) {
    if (!env.DEPLOY_HOOK_URL) throw new Error('DEPLOY_HOOK_URL is not set, so the nightly update cannot start');
    const r = await fetch(env.DEPLOY_HOOK_URL, { method: 'POST' });
    if (!r.ok) throw new Error('The rebuild did not start: ' + r.status);
  },
  fetch: () => new Response('Not found', { status: 404 }),
};
