const {
  Events,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  UserSelectMenuBuilder,
  StringSelectMenuBuilder,
  ChannelType,
} = require('discord.js');
const { getTempChannel, getGuildConfig, saveState, removeTempChannel } = require('../utils/tempVoiceStore');
const { parsePanelId, ownerPerms } = require('../utils/controlPanel');

function getContext(interaction, client) {
  const channel = interaction.channel;
  if (!channel || !channel.isVoiceBased()) return { error: 'This control panel must be used inside a temp voice channel.' };
  const info = getTempChannel(client.tempVoiceState, interaction.guildId, channel.id);
  if (!info) return { error: 'This channel is not a tracked temporary voice channel.' };
  return { channel, info };
}

function ensureOwner(interaction, info) {
  if (info.ownerId !== interaction.user.id) return 'Only the channel owner can use this control.';
  return null;
}

async function ensureSameVoiceChannel(interaction, channel) {
  const member = interaction.member;
  const voiceChannelId = member?.voice?.channelId;
  if (voiceChannelId !== channel.id) {
    return 'You must be in this voice channel to use its controls.';
  }
  return null;
}

async function setOverwrite(channel, targetId, patch) {
  await channel.permissionOverwrites.edit(targetId, patch);
}

function promptUserSelect(action, placeholder) {
  const menu = new UserSelectMenuBuilder()
    .setCustomId(`tvsel:${action}`)
    .setPlaceholder(placeholder)
    .setMinValues(1)
    .setMaxValues(1);
  return { components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral };
}

module.exports = {
  name: Events.InteractionCreate,
  async execute(interaction, client) {
    try {
      // Slash commands
      if (interaction.isChatInputCommand()) {
        const command = client.commands.get(interaction.commandName);
        if (!command) return;
        await command.execute(interaction, client);
        return;
      }

      // Button controls
      if (interaction.isButton()) {
        const parsed = parsePanelId(interaction.customId);
        if (!parsed) return;
        const { action } = parsed;
        const ctx = getContext(interaction, client);
        if (ctx.error) return interaction.reply({ content: ctx.error, flags: MessageFlags.Ephemeral });
        const { channel, info } = ctx;

        // claim is special (non-owner allowed if owner left)
        if (action === 'claim') {
          const ownerStillHere = channel.members.has(info.ownerId);
          if (ownerStillHere) return interaction.reply({ content: 'The channel owner is still in the channel.', flags: MessageFlags.Ephemeral });
          const notInVc = await ensureSameVoiceChannel(interaction, channel);
          if (notInVc) return interaction.reply({ content: notInVc, flags: MessageFlags.Ephemeral });
          const cfg = getGuildConfig(client.tempVoiceState, interaction.guildId);
          if (cfg.channels[channel.id]) {
            cfg.channels[channel.id].ownerId = interaction.user.id;
            await channel.permissionOverwrites.edit(interaction.user.id, ownerPerms()).catch(() => {});
            saveState(client.tempVoiceState);
          }
          await channel.send(`👑 <@${interaction.user.id}> has claimed ownership of this channel.`).catch(() => {});
          return interaction.reply({ content: 'You are now the owner of this channel.', flags: MessageFlags.Ephemeral });
        }

        const ownerErr = ensureOwner(interaction, info);
        if (ownerErr) return interaction.reply({ content: ownerErr, flags: MessageFlags.Ephemeral });
        const sameVcErr = await ensureSameVoiceChannel(interaction, channel);
        if (sameVcErr) return interaction.reply({ content: sameVcErr, flags: MessageFlags.Ephemeral });

        if (action === 'lock') {
          await setOverwrite(channel, interaction.guild.roles.everyone.id, { Connect: false });
          await setOverwrite(channel, interaction.user.id, { Connect: true, ViewChannel: true });
          return interaction.reply({ content: '🔒 Channel locked.', flags: MessageFlags.Ephemeral });
        }
        if (action === 'unlock') {
          await setOverwrite(channel, interaction.guild.roles.everyone.id, { Connect: null });
          return interaction.reply({ content: '🔓 Channel unlocked.', flags: MessageFlags.Ephemeral });
        }
        if (action === 'hide') {
          await setOverwrite(channel, interaction.guild.roles.everyone.id, { ViewChannel: false });
          await setOverwrite(channel, interaction.user.id, { ViewChannel: true, Connect: true });
          return interaction.reply({ content: '🙈 Channel hidden.', flags: MessageFlags.Ephemeral });
        }
        if (action === 'reveal') {
          await setOverwrite(channel, interaction.guild.roles.everyone.id, { ViewChannel: null });
          return interaction.reply({ content: '👁️ Channel revealed.', flags: MessageFlags.Ephemeral });
        }
        if (action === 'delete') {
          await interaction.reply({ content: '🗑️ Deleting channel...', flags: MessageFlags.Ephemeral }).catch(() => {});
          removeTempChannel(client.tempVoiceState, interaction.guildId, channel.id);
          await channel.delete('Temp voice channel deleted by owner').catch(() => {});
          return;
        }

        if (action === 'name') {
          const modal = new ModalBuilder().setCustomId('tvmodal:name').setTitle('Rename Temp Channel');
          const input = new TextInputBuilder()
            .setCustomId('name')
            .setLabel('New channel name')
            .setStyle(TextInputStyle.Short)
            .setMinLength(1)
            .setMaxLength(100)
            .setValue(channel.name.slice(0, 100))
            .setRequired(true);
          modal.addComponents(new ActionRowBuilder().addComponents(input));
          return interaction.showModal(modal);
        }

        if (action === 'limit') {
          const modal = new ModalBuilder().setCustomId('tvmodal:limit').setTitle('Set User Limit');
          const input = new TextInputBuilder()
            .setCustomId('limit')
            .setLabel('User limit (0 = unlimited, 1-99)')
            .setStyle(TextInputStyle.Short)
            .setMinLength(1)
            .setMaxLength(2)
            .setValue(String(channel.userLimit ?? 0))
            .setRequired(true);
          modal.addComponents(new ActionRowBuilder().addComponents(input));
          return interaction.showModal(modal);
        }

        if (action === 'region') {
          let regions = [];
          try {
            const fetched = await interaction.guild.fetchVoiceRegions();
            regions = [...fetched.values()].slice(0, 25);
          } catch {
            regions = [];
          }
          const options = [
            { label: 'Automatic', value: 'auto', description: 'Let Discord pick the best region', default: !channel.rtcRegion },
            ...regions.map((r) => ({
              label: r.name.slice(0, 100),
              value: r.id.slice(0, 100),
              description: r.id.slice(0, 100),
              default: channel.rtcRegion === r.id,
            })),
          ].slice(0, 25);
          const menu = new StringSelectMenuBuilder()
            .setCustomId('tvsel:region')
            .setPlaceholder('Select a voice region')
            .setMinValues(1)
            .setMaxValues(1)
            .addOptions(options);
          return interaction.reply({ content: '🌍 Choose a region:', components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral });
        }

        if (action === 'trust') return interaction.reply(promptUserSelect('trust', 'Select a user to trust'));
        if (action === 'untrust') return interaction.reply(promptUserSelect('untrust', 'Select a user to untrust'));
        if (action === 'block') return interaction.reply(promptUserSelect('block', 'Select a user to block'));
        if (action === 'unblock') return interaction.reply(promptUserSelect('unblock', 'Select a user to unblock'));
        if (action === 'kick') return interaction.reply(promptUserSelect('kick', 'Select a user to kick'));
        if (action === 'transfer') return interaction.reply(promptUserSelect('transfer', 'Select a user to transfer ownership to'));

        return interaction.reply({ content: 'Unknown control.', flags: MessageFlags.Ephemeral });
      }

      // Modal submits
      if (interaction.isModalSubmit()) {
        if (!interaction.customId.startsWith('tvmodal:')) return;
        const action = interaction.customId.split(':')[1];
        const ctx = getContext(interaction, client);
        if (ctx.error) return interaction.reply({ content: ctx.error, flags: MessageFlags.Ephemeral });
        const { channel, info } = ctx;
        const ownerErr = ensureOwner(interaction, info);
        if (ownerErr) return interaction.reply({ content: ownerErr, flags: MessageFlags.Ephemeral });
        const sameVcErr = await ensureSameVoiceChannel(interaction, channel);
        if (sameVcErr) return interaction.reply({ content: sameVcErr, flags: MessageFlags.Ephemeral });

        if (action === 'name') {
          const name = interaction.fields.getTextInputValue('name').trim().slice(0, 100);
          if (!name) return interaction.reply({ content: 'Name cannot be empty.', flags: MessageFlags.Ephemeral });
          await channel.setName(name, `Temp VC rename by ${interaction.user.tag}`);
          return interaction.reply({ content: `✏️ Renamed channel to **${name}**.`, flags: MessageFlags.Ephemeral });
        }

        if (action === 'limit') {
          const raw = interaction.fields.getTextInputValue('limit').trim();
          const n = Number(raw);
          if (!Number.isInteger(n) || n < 0 || n > 99) {
            return interaction.reply({ content: 'Please enter a valid number from 0 to 99.', flags: MessageFlags.Ephemeral });
          }
          await channel.setUserLimit(n, `Temp VC limit by ${interaction.user.tag}`);
          return interaction.reply({ content: `👥 User limit set to ${n === 0 ? 'unlimited' : n}.`, flags: MessageFlags.Ephemeral });
        }
      }

      // User select menus
      if (interaction.isUserSelectMenu()) {
        if (!interaction.customId.startsWith('tvsel:')) return;
        const action = interaction.customId.split(':')[1];
        const ctx = getContext(interaction, client);
        if (ctx.error) return interaction.reply({ content: ctx.error, flags: MessageFlags.Ephemeral });
        const { channel, info } = ctx;
        const ownerErr = ensureOwner(interaction, info);
        if (ownerErr) return interaction.reply({ content: ownerErr, flags: MessageFlags.Ephemeral });
        const sameVcErr = await ensureSameVoiceChannel(interaction, channel);
        if (sameVcErr) return interaction.reply({ content: sameVcErr, flags: MessageFlags.Ephemeral });

        const targetId = interaction.values[0];
        if (!targetId) return interaction.reply({ content: 'No user selected.', flags: MessageFlags.Ephemeral });
        if (targetId === interaction.user.id && ['block', 'kick', 'transfer'].includes(action)) {
          return interaction.reply({ content: 'You cannot do that to yourself.', flags: MessageFlags.Ephemeral });
        }
        const targetMember = interaction.guild.members.cache.get(targetId) || await interaction.guild.members.fetch(targetId).catch(() => null);

        if (action === 'trust') {
          await setOverwrite(channel, targetId, { ViewChannel: true, Connect: true, Speak: true, Stream: true });
          return interaction.reply({ content: `✅ Trusted <@${targetId}>.`, flags: MessageFlags.Ephemeral });
        }
        if (action === 'untrust') {
          // remove explicit allow (reset to neutral)
          await setOverwrite(channel, targetId, { ViewChannel: null, Connect: null, Speak: null, Stream: null });
          return interaction.reply({ content: `🚫 Untrusted <@${targetId}> (permissions reset).`, flags: MessageFlags.Ephemeral });
        }
        if (action === 'block') {
          await setOverwrite(channel, targetId, { Connect: false, ViewChannel: false });
          if (targetMember?.voice?.channelId === channel.id) {
            await targetMember.voice.disconnect('Blocked from temp voice channel').catch(() => {});
          }
          return interaction.reply({ content: `⛔ Blocked <@${targetId}>.`, flags: MessageFlags.Ephemeral });
        }
        if (action === 'unblock') {
          await setOverwrite(channel, targetId, { Connect: null, ViewChannel: null });
          return interaction.reply({ content: `🔓 Unblocked <@${targetId}>.`, flags: MessageFlags.Ephemeral });
        }
        if (action === 'kick') {
          if (!targetMember?.voice?.channelId || targetMember.voice.channelId !== channel.id) {
            return interaction.reply({ content: 'That user is not in your channel.', flags: MessageFlags.Ephemeral });
          }
          await targetMember.voice.disconnect('Kicked from temp voice channel').catch(() => {});
          return interaction.reply({ content: `👢 Kicked <@${targetId}> from the channel.`, flags: MessageFlags.Ephemeral });
        }
        if (action === 'transfer') {
          if (!targetMember) return interaction.reply({ content: 'User not found in this server.', flags: MessageFlags.Ephemeral });
          if (targetMember.voice?.channelId !== channel.id) {
            return interaction.reply({ content: 'The new owner must be in the channel.', flags: MessageFlags.Ephemeral });
          }
          const cfg = getGuildConfig(client.tempVoiceState, interaction.guildId);
          if (cfg.channels[channel.id]) {
            cfg.channels[channel.id].ownerId = targetId;
            saveState(client.tempVoiceState);
          }
          await channel.permissionOverwrites.edit(targetId, ownerPerms()).catch(() => {});
          await channel.send(`🔁 Ownership transferred to <@${targetId}> by <@${interaction.user.id}>.`).catch(() => {});
          return interaction.reply({ content: `🔁 Transferred ownership to <@${targetId}>.`, flags: MessageFlags.Ephemeral });
        }
      }

      // String select menus (region)
      if (interaction.isStringSelectMenu()) {
        if (interaction.customId !== 'tvsel:region') return;
        const ctx = getContext(interaction, client);
        if (ctx.error) return interaction.reply({ content: ctx.error, flags: MessageFlags.Ephemeral });
        const { channel, info } = ctx;
        const ownerErr = ensureOwner(interaction, info);
        if (ownerErr) return interaction.reply({ content: ownerErr, flags: MessageFlags.Ephemeral });
        const sameVcErr = await ensureSameVoiceChannel(interaction, channel);
        if (sameVcErr) return interaction.reply({ content: sameVcErr, flags: MessageFlags.Ephemeral });

        const value = interaction.values[0];
        const rtcRegion = value === 'auto' ? null : value;
        await channel.setRTCRegion(rtcRegion, `Temp VC region change by ${interaction.user.tag}`);
        return interaction.update({ content: `🌍 Region set to **${value === 'auto' ? 'Automatic' : value}**.`, components: [] });
      }
    } catch (error) {
      console.error('Interaction error:', error);
      const payload = { content: 'There was an error while handling this interaction.', flags: MessageFlags.Ephemeral };
      if (interaction.replied || interaction.deferred) await interaction.followUp(payload).catch(() => {});
      else await interaction.reply(payload).catch(() => {});
    }
  },
};
