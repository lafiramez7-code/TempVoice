const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionFlagsBits,
} = require('discord.js');

const PANEL_PREFIX = 'tv';

function panelCustomId(action) {
  return `${PANEL_PREFIX}:${action}`;
}

function parsePanelId(customId) {
  if (!customId || !customId.startsWith(`${PANEL_PREFIX}:`)) return null;
  const [, action, ...rest] = customId.split(':');
  return { action, rest };
}

function buildControlPanel(channel, owner) {
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('🎧 Temp Voice Controls')
    .setDescription(
      `Owner: <@${owner.id}>\n` +
        `Use the buttons below to manage **${channel.name}**.\n\n` +
        `**Available controls:** unlock/lock • name • reveal/hide • unblock/block • kick • limit • region • trust/untrust • claim • transfer • delete`,
    )
    .setFooter({ text: 'Only the channel owner can use most controls (anyone can claim if owner left).' });

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(panelCustomId('unlock')).setLabel('Unlock').setEmoji('🔓').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(panelCustomId('lock')).setLabel('Lock').setEmoji('🔒').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(panelCustomId('reveal')).setLabel('Reveal').setEmoji('👁️').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(panelCustomId('hide')).setLabel('Hide').setEmoji('🙈').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(panelCustomId('name')).setLabel('Name').setEmoji('✏️').setStyle(ButtonStyle.Primary),
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(panelCustomId('limit')).setLabel('Limit').setEmoji('👥').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(panelCustomId('region')).setLabel('Region').setEmoji('🌍').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(panelCustomId('claim')).setLabel('Claim').setEmoji('👑').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(panelCustomId('transfer')).setLabel('Transfer').setEmoji('🔁').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(panelCustomId('delete')).setLabel('Delete').setEmoji('🗑️').setStyle(ButtonStyle.Danger),
  );

  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(panelCustomId('trust')).setLabel('Trust').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(panelCustomId('untrust')).setLabel('Untrust').setEmoji('🚫').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(panelCustomId('block')).setLabel('Block').setEmoji('⛔').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(panelCustomId('unblock')).setLabel('Unblock').setEmoji('🔓').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(panelCustomId('kick')).setLabel('Kick').setEmoji('👢').setStyle(ButtonStyle.Danger),
  );

  return { embeds: [embed], components: [row1, row2, row3] };
}

function ownerPerms() {
  return {
    ViewChannel: true,
    Connect: true,
    Speak: true,
    Stream: true,
    UseVAD: true,
    SendMessages: true,
    ManageChannels: true,
    MoveMembers: true,
    MuteMembers: true,
    DeafenMembers: true,
  };
}

module.exports = {
  PANEL_PREFIX,
  panelCustomId,
  parsePanelId,
  buildControlPanel,
  ownerPerms,
};
