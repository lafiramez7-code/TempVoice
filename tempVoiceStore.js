const { readJson, writeJson } = require('./storage');

const FILE = 'tempvoice.json';

const defaultState = () => ({
  guilds: {
    // [guildId]: {
    //   joinToCreateChannelId: string,
    //   categoryId?: string,
    //   requiredRoleId?: string,
    //   template: string,
    //   userLimit: number,
    //   bitrateKbps?: number,
    //   channels: { [channelId]: { ownerId: string, createdAt: number } }
    // }
  },
});

function loadState() {
  const state = readJson(FILE, defaultState());
  if (!state || typeof state !== 'object' || !state.guilds) return defaultState();
  return state;
}

function saveState(state) {
  writeJson(FILE, state);
}

const DEFAULT_REQUIRED_ROLE_ID = '1533942865577906196';
const DEFAULT_TEMPLATE = '🎧 {user}';

function getGuildConfig(state, guildId) {
  if (!state.guilds[guildId]) {
    state.guilds[guildId] = {
      joinToCreateChannelId: process.env.JOIN_TO_CREATE_CHANNEL_ID || '',
      categoryId: process.env.TEMP_CHANNEL_CATEGORY_ID || '',
      requiredRoleId: process.env.REQUIRED_ROLE_ID || DEFAULT_REQUIRED_ROLE_ID,
      template: process.env.DEFAULT_TEMPLATE || DEFAULT_TEMPLATE,
      userLimit: Number(process.env.DEFAULT_USER_LIMIT || 0) || 0,
      bitrateKbps: process.env.DEFAULT_BITRATE_KBPS ? Number(process.env.DEFAULT_BITRATE_KBPS) : undefined,
      channels: {},
    };
  }
  // Ensure shape
  const cfg = state.guilds[guildId];
  cfg.channels = cfg.channels || {};
  if (typeof cfg.template !== 'string' || !cfg.template.trim()) cfg.template = DEFAULT_TEMPLATE;
  if (typeof cfg.userLimit !== 'number') cfg.userLimit = Number(cfg.userLimit || 0) || 0;
  // Default to the verified role if none was configured
  if (!cfg.requiredRoleId) cfg.requiredRoleId = DEFAULT_REQUIRED_ROLE_ID;
  return cfg;
}

function setGuildConfig(state, guildId, patch) {
  const cfg = getGuildConfig(state, guildId);
  Object.assign(cfg, patch);
  // clean empty strings
  for (const k of ['joinToCreateChannelId', 'categoryId', 'requiredRoleId']) {
    if (cfg[k] === null || cfg[k] === undefined) cfg[k] = '';
  }
  saveState(state);
  return cfg;
}

function recordTempChannel(state, guildId, channelId, ownerId) {
  const cfg = getGuildConfig(state, guildId);
  cfg.channels[channelId] = { ownerId, createdAt: Date.now() };
  saveState(state);
}

function removeTempChannel(state, guildId, channelId) {
  const cfg = getGuildConfig(state, guildId);
  if (cfg.channels[channelId]) {
    delete cfg.channels[channelId];
    saveState(state);
    return true;
  }
  return false;
}

function getTempChannel(state, guildId, channelId) {
  const cfg = getGuildConfig(state, guildId);
  return cfg.channels[channelId] || null;
}

function listTempChannels(state, guildId) {
  const cfg = getGuildConfig(state, guildId);
  return Object.entries(cfg.channels).map(([id, info]) => ({ id, ...info }));
}

function formatChannelName(template, member, count) {
  const user = member.displayName || member.user.username;
  const username = member.user.username;
  const tag = member.user.tag || `${member.user.username}`;
  const replacements = {
    '{user}': user,
    '{username}': username,
    '{tag}': tag,
    '{count}': String(count ?? 1),
  };
  let out = String(template || "🎧 {user}'s Room" || "🔥{user}'s Room" || "🎶 {user}'s Room" || "♟️{user}'s Room" || " 🩶{user}'s Room" ||
    "🍀 {user}'s Room" || "🌸 {user}'s Room" || "🕊️ {user}'s Room" || "☄️{user}'s Room" || " 🌼{user}'s Room" || "🎮 {user}'s Room"
  );
  for (const [key, val] of Object.entries(replacements)) out = out.split(key).join(val);
  // Discord channel name limit is 100 chars; keep it tidy
  out = out.trim().slice(0, 100) || `🎧 ${user}`;
  return out;
}

module.exports = {
  loadState,
  saveState,
  getGuildConfig,
  setGuildConfig,
  recordTempChannel,
  removeTempChannel,
  getTempChannel,
  listTempChannels,
  formatChannelName,
};
