const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTempChannel, getGuildConfig, saveState } = require('../utils/tempVoiceStore');

function getOwnedTempChannel(interaction, client) {
  const member = interaction.member;
  const voice = member?.voice;
  const channel = voice?.channel;
  if (!channel) return { error: 'You must be in your temporary voice channel to use this command.' };

  const info = getTempChannel(client.tempVoiceState, interaction.guildId, channel.id);
  if (!info) return { error: 'This channel is not a tracked temporary voice channel.' };
  if (info.ownerId !== interaction.user.id) return { error: 'Only the channel owner can do that.' };
  return { channel, info };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('vc')
    .setDescription('Manage your temporary voice channel.')
    .addSubcommand((sub) =>
      sub
        .setName('rename')
        .setDescription('Rename your temp voice channel.')
        .addStringOption((opt) => opt.setName('name').setDescription('New channel name').setRequired(true).setMaxLength(100)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('limit')
        .setDescription('Set the user limit for your temp voice channel.')
        .addIntegerOption((opt) => opt.setName('users').setDescription('0 = unlimited').setRequired(true).setMinValue(0).setMaxValue(99)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('lock')
        .setDescription('Lock your channel (prevent others from connecting).'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('unlock')
        .setDescription('Unlock your channel (allow others to connect).'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('permit')
        .setDescription('Allow a specific user to connect to your locked channel.')
        .addUserOption((opt) => opt.setName('user').setDescription('User to permit').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('reject')
        .setDescription('Remove a user from your channel and block them from rejoining.')
        .addUserOption((opt) => opt.setName('user').setDescription('User to reject').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('claim')
        .setDescription('Claim ownership if the original owner left the temp channel.'),
    ),

  async execute(interaction, client) {
    if (!interaction.inGuild()) {
      return interaction.reply({ content: 'This command can only be used in a server.', flags: MessageFlags.Ephemeral });
    }

    const sub = interaction.options.getSubcommand();

    if (sub === 'claim') {
      const member = interaction.member;
      const channel = member?.voice?.channel;
      if (!channel) return interaction.reply({ content: 'You must be in the temp voice channel to claim it.', flags: MessageFlags.Ephemeral });
      const info = getTempChannel(client.tempVoiceState, interaction.guildId, channel.id);
      if (!info) return interaction.reply({ content: 'This channel is not a tracked temporary voice channel.', flags: MessageFlags.Ephemeral });

      const ownerStillHere = channel.members.has(info.ownerId);
      if (ownerStillHere) {
        return interaction.reply({ content: 'The channel owner is still in the channel.', flags: MessageFlags.Ephemeral });
      }

      // Transfer ownership
      const cfg = getGuildConfig(client.tempVoiceState, interaction.guildId);
      if (cfg.channels[channel.id]) {
        cfg.channels[channel.id].ownerId = interaction.user.id;
        // also grant owner perms
        await channel.permissionOverwrites.edit(interaction.user.id, {
          ViewChannel: true,
          Connect: true,
          Speak: true,
          Stream: true,
          UseVAD: true,
          ManageChannels: true,
          MoveMembers: true,
          MuteMembers: true,
          DeafenMembers: true,
        }).catch(() => {});
        // persist via setGuildConfig noop-ish
        const { saveState } = require('../utils/tempVoiceStore');
        saveState(client.tempVoiceState);
      }
      return interaction.reply({ content: `You are now the owner of ${channel}.`, flags: MessageFlags.Ephemeral });
    }

    const owned = getOwnedTempChannel(interaction, client);
    if (owned.error) return interaction.reply({ content: owned.error, flags: MessageFlags.Ephemeral });
    const { channel } = owned;

    if (sub === 'rename') {
      const name = interaction.options.getString('name', true).trim();
      await channel.setName(name, `Temp VC rename by ${interaction.user.tag}`);
      return interaction.reply({ content: `Renamed your channel to **${name}**.`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'limit') {
      const users = interaction.options.getInteger('users', true);
      await channel.setUserLimit(users, `Temp VC limit by ${interaction.user.tag}`);
      return interaction.reply({ content: `User limit set to ${users === 0 ? 'unlimited' : users}.`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'lock') {
      // Deny connect for @everyone, keep owner allowed
      await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { Connect: false });
      await channel.permissionOverwrites.edit(interaction.user.id, { Connect: true, ViewChannel: true });
      return interaction.reply({ content: 'Your channel is now locked.', flags: MessageFlags.Ephemeral });
    }

    if (sub === 'unlock') {
      await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { Connect: null });
      return interaction.reply({ content: 'Your channel is now unlocked.', flags: MessageFlags.Ephemeral });
    }

    if (sub === 'permit') {
      const user = interaction.options.getUser('user', true);
      await channel.permissionOverwrites.edit(user.id, { Connect: true, ViewChannel: true });
      return interaction.reply({ content: `Permitted ${user} to join your channel.`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'reject') {
      const user = interaction.options.getUser('user', true);
      await channel.permissionOverwrites.edit(user.id, { Connect: false });
      const member = interaction.guild.members.cache.get(user.id) || await interaction.guild.members.fetch(user.id).catch(() => null);
      if (member?.voice?.channelId === channel.id) {
        await member.voice.disconnect('Rejected from temp voice channel').catch(() => {});
      }
      return interaction.reply({ content: `Rejected ${user} from your channel.`, flags: MessageFlags.Ephemeral });
    }

    return interaction.reply({ content: 'Unknown subcommand.', flags: MessageFlags.Ephemeral });
  },
};
