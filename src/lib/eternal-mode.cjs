const defaults = require('../../etc/default/defaults.json');

function eternalSession({
  uid, confined = false, agent = defaults.backend_agent,
  permissions = defaults.backend_permissions, reasoning = defaults.backend_reasoning,
} = {}) {
  const access = confined ? 'read-only' : permissions;
  const mode = access === 'yolo' ? (uid === 0 ? 'exodus' : 'genesis') : 'samuel';
  return {
    mode, uid: uid ?? null,
    agent: mode === 'samuel' ? 'codex' : agent,
    permissions: access,
    reasoning,
  };
}

module.exports = { eternalSession };
