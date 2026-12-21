const { SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags } = require('discord.js');
const { getGuildConfig, setGuildConfig, listTempChannels } = require('../utils/tempVoiceStore');

function ensureGuild(interaction) {
  if (!interaction.inGuild()) {
    throw new Error('This command can only be used in a server.');
  }
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('tempvoice')
    .setDescription('Configure temporary voice channels (join-to-create).')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('setup')
        .setDescription('Set the join-to-create channel and required role.')
        .addChannelOption((opt) =>
          opt
            .setName('join_channel')
            .setDescription('Voice channel users join to create a temp channel')
            .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
            .setRequired(true),
        )
        .addRoleOption((opt) =>
          opt
            .setName('role')
            .setDescription('Role required to use temp voice channels')
            .setRequired(true),
        )
        .addChannelOption((opt) =>
          opt
            .setName('category')
            .setDescription('Category to create temp channels in (defaults to the join channel category)')
            .addChannelTypes(ChannelType.GuildCategory)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('template')
        .setDescription('Set the channel name template.')
        .addStringOption((opt) =>
          opt
            .setName('template')
            .setDescription("Template (placeholders: {user} {username} {tag} {count})")
            .setRequired(true)
            .setMaxLength(100),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('limit')
        .setDescription('Set the default user limit for created channels.')
        .addIntegerOption((opt) =>
          opt
            .setName('users')
            .setDescription('User limit (0 = unlimited)')
            .setRequired(true)
            .setMinValue(0)
            .setMaxValue(99),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('bitrate')
        .setDescription('Set the default bitrate (kbps) for created channels.')
        .addIntegerOption((opt) =>
          opt
            .setName('kbps')
            .setDescription('Bitrate in kbps (8-384 depending on server). Leave out to clear.')
            .setRequired(false)
            .setMinValue(8)
            .setMaxValue(384),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName('config').setDescription('Show the current temp voice configuration.'),
    )
    .addSubcommand((sub) =>
      sub.setName('list').setDescription('List active tracked temporary voice channels.'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('disable')
        .setDescription('Disable temp voice creation (clears the join-to-create channel).'),
    ),

  async execute(interaction, client) {
    ensureGuild(interaction);

    const sub = interaction.options.getSubcommand();
    const state = client.tempVoiceState;
    const guildId = interaction.guildId;

    if (sub === 'setup') {
      const joinChannel = interaction.options.getChannel('join_channel', true);
      const role = interaction.options.getRole('role', true);
      const category = interaction.options.getChannel('category', false);

      const cfg = setGuildConfig(state, guildId, {
        joinToCreateChannelId: joinChannel.id,
        requiredRoleId: role.id,
        categoryId: category ? category.id : (joinChannel.parentId || ''),
      });

      return interaction.reply({
        content:
          `Temp voice configured.\n` +
          `- Join-to-create: <#${cfg.joinToCreateChannelId}>\n` +
          `- Required role: <@&${cfg.requiredRoleId}>\n` +
          `- Category: ${cfg.categoryId ? `<#${cfg.categoryId}>` : '(none / join channel category)'}\n` +
          `- Template: \`${cfg.template}\`\n` +
          `- User limit: ${cfg.userLimit || 'unlimited'}`,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'template') {
      const template = interaction.options.getString('template', true).trim();
      const cfg = setGuildConfig(state, guildId, { template });
      return interaction.reply({
        content: `Template updated to: \`${cfg.template}\`\nPlaceholders: \`{user}\`, \`{username}\`, \`{tag}\`, \`{count}\``,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'limit') {
      const users = interaction.options.getInteger('users', true);
      const cfg = setGuildConfig(state, guildId, { userLimit: users });
      return interaction.reply({
        content: `Default user limit set to: ${cfg.userLimit === 0 ? 'unlimited' : cfg.userLimit}`,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'bitrate') {
      const kbps = interaction.options.getInteger('kbps', false);
      const cfg = setGuildConfig(state, guildId, { bitrateKbps: kbps ?? undefined });
      return interaction.reply({
        content: `Default bitrate set to: ${cfg.bitrateKbps ? `${cfg.bitrateKbps} kbps` : 'Discord default'}`,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'config') {
      const cfg = getGuildConfig(state, guildId);
      return interaction.reply({
        content:
          `**Temp voice config**\n` +
          `- Join-to-create: ${cfg.joinToCreateChannelId ? `<#${cfg.joinToCreateChannelId}>` : '(not set)'}\n` +
          `- Required role: ${cfg.requiredRoleId ? `<@&${cfg.requiredRoleId}>` : '(not set)'}\n` +
          `- Category: ${cfg.categoryId ? `<#${cfg.categoryId}>` : '(join channel category / none)'}\n` +
          `- Template: \`${cfg.template}\`\n` +
          `- User limit: ${cfg.userLimit || 'unlimited'}\n` +
          `- Bitrate: ${cfg.bitrateKbps ? `${cfg.bitrateKbps} kbps` : 'default'}\n` +
          `- Active tracked channels: ${Object.keys(cfg.channels || {}).length}`,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'list') {
      const entries = listTempChannels(state, guildId);
      if (entries.length === 0) {
        return interaction.reply({ content: 'No active temporary voice channels are being tracked.', flags: MessageFlags.Ephemeral });
      }
      const lines = await Promise.all(entries.map(async (e) => {
        const ch = interaction.guild.channels.cache.get(e.id) || await interaction.guild.channels.fetch(e.id).catch(() => null);
        const name = ch ? `<#${ch.id}>` : `#deleted (${e.id})`;
        return `- ${name} — owner <@${e.ownerId}>`;
      }));
      return interaction.reply({ content: `**Tracked temp channels**\n${lines.join('\n')}`.slice(0, 1900), flags: MessageFlags.Ephemeral });
    }

    if (sub === 'disable') {
      setGuildConfig(state, guildId, { joinToCreateChannelId: '' });
      return interaction.reply({ content: 'Temp voice creation disabled (join-to-create channel cleared).', flags: MessageFlags.Ephemeral });
    }

    return interaction.reply({ content: 'Unknown subcommand.', flags: MessageFlags.Ephemeral });
  },
};
