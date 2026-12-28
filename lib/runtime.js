// An old deployment may still contain live credentials. Never infer consent from their presence.
const legacy = process.env.MG_RUNTIME === 'legacy'
module.exports = Object.freeze({
    legacy,
    railway: legacy ? process.env.RAILWAY_BACKEND_URL : undefined,
    anthropic: legacy ? process.env.ANTHROPIC_API_KEY : undefined,
    workflows: legacy ? process.env.N8N_WEBHOOK_BASE_URL : undefined
})
