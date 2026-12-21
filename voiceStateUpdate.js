const { Events, ChannelType, PermissionFlagsBits } = require('discord.js');
const { getGuildConfig, recordTempChannel, removeTempChannel, getTempChannel, formatChannelName } = require('../utils/tempVoiceStore');
const { buildControlPanel, ownerPerms } = require('../utils/controlPanel');

function memberHasRequiredRole(member, requiredRoleId) {
  if (!requiredRoleId) return true; // if not configured, don't block (setup should set this)
  return member.roles.cache.has(requiredRoleId);
}

async function resolveJoinChannel(guild, cfg) {
  if (!cfg.joinToCreateChannelId) return null;
  return guild.channels.cache.get(cfg.joinToCreateChannelId) || await guild.channels.fetch(cfg.joinToCreateChannelId).catch(() => null);
}

async function resolveCategory(guild, cfg, joinChannel) {
  const categoryId = cfg.categoryId || joinChannel?.parentId;
  if (!categoryId) return null;
  const ch = guild.channels.cache.get(categoryId) || await guild.channels.fetch(categoryId).catch(() => null);
  if (!ch || ch.type !== ChannelType.GuildCategory) return null;
  return ch;
}

module.exports = {
  name: Events.VoiceStateUpdate,
  async execute(oldState, newState, client) {
    const guild = newState.guild || oldState.guild;
    if (!guild) return;

    const state = client.tempVoiceState;
    const cfg = getGuildConfig(state, guild.id);

    // Handle leaving a temp channel: delete if empty
    if (oldState.channelId && oldState.channelId !== newState.channelId) {
      const tracked = getTempChannel(state, guild.id, oldState.channelId);
      if (tracked) {
        const oldChannel = oldState.channel || guild.channels.cache.get(oldState.channelId) || await guild.channels.fetch(oldState.channelId).catch(() => null);
        if (!oldChannel || (oldChannel.isVoiceBased() && oldChannel.members.size === 0)) {
          if (oldChannel) await oldChannel.delete('Temp voice channel empty').catch(() => {});
          removeTempChannel(state, guild.id, oldState.channelId);
        }
      }
    }

    // Only act on joins/moves into a channel
    if (!newState.channelId) return;
    if (oldState.channelId === newState.channelId) return;

    const member = newState.member || await guild.members.fetch(newState.id).catch(() => null);
    if (!member || member.user.bot) return;

    // Role gate: block users without the required role from joining the create channel
    // or any tracked temp voice channel.
    const joiningTrackedTemp = !!getTempChannel(state, guild.id, newState.channelId);
    const joinChannel = await resolveJoinChannel(guild, cfg);
    const joiningCreateChannel = !!joinChannel && newState.channelId === joinChannel.id;

    if ((joiningCreateChannel || joiningTrackedTemp) && cfg.requiredRoleId && !memberHasRequiredRole(member, cfg.requiredRoleId)) {
      await newState.disconnect('Missing required role for temp voice').catch(() => {});
      await member.send(`You need the required role to use temporary voice channels in **${guild.name}**.`).catch(() => {});
      return;
    }

    // Only the join-to-create channel triggers creation
    if (!joiningCreateChannel) return;

    // If user already owns an existing temp channel, move them there instead of creating another
    const existing = Object.entries(cfg.channels || {}).find(([, info]) => info.ownerId === member.id);
    if (existing) {
      const [existingId] = existing;
      const existingChannel = guild.channels.cache.get(existingId) || await guild.channels.fetch(existingId).catch(() => null);
      if (existingChannel && existingChannel.isVoiceBased()) {
        await newState.setChannel(existingChannel.id, 'Moved to existing temp voice channel').catch(() => {});
        return;
      } else {
        removeTempChannel(state, guild.id, existingId);
      }
    }

    const category = await resolveCategory(guild, cfg, joinChannel);
    const name = formatChannelName(cfg.template, member, 1);

    // Create the temp channel
    let tempChannel;
    try {
      tempChannel = await guild.channels.create({
        name,
        type: ChannelType.GuildVoice,
        parent: category?.id,
        userLimit: cfg.userLimit && cfg.userLimit > 0 ? cfg.userLimit : undefined,
        bitrate: cfg.bitrateKbps ? Math.max(8000, Math.floor(cfg.bitrateKbps * 1000)) : undefined,
        permissionOverwrites: [
          {
            id: member.id,
            allow: Object.keys(ownerPerms()).filter((k) => ownerPerms()[k]),
          },
        ],
        reason: `Temp voice channel for ${member.user.tag}`,
      });
    } catch (err) {
      console.error('Failed to create temp voice channel:', err);
      await member.send(`I couldn't create a temporary voice channel in **${guild.name}**. Please check my permissions (Manage Channels, Move Members).`).catch(() => {});
      return;
    }

    recordTempChannel(state, guild.id, tempChannel.id, member.id);

    // Move the user into their new channel
    const moved = await newState.setChannel(tempChannel.id, 'Moved to new temp voice channel').then(() => true).catch(async (err) => {
      console.error('Failed to move member to temp channel:', err);
      // If move failed, clean up the empty channel
      await tempChannel.delete('Cleanup after failed move').catch(() => {});
      removeTempChannel(state, guild.id, tempChannel.id);
      return false;
    });
    if (!moved) return;

    // Send the control panel into the voice channel's text chat (voice text chat)
    const panel = buildControlPanel(tempChannel, member);
    await tempChannel.send(panel).catch(() => {});
  },
};
