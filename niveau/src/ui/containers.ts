// DESTINATION: niveau/src/ui/containers.ts
/**
 * Boîte à outils « Components V2 » : TOUS les messages du bot sont des Containers (plus aucun embed).
 * Règles Discord à retenir :
 *  - un message V2 n'a ni `content` ni `embeds` : tout passe par des composants ;
 *  - le flag IsComponentsV2 doit être renvoyé à chaque reply / update / edit ;
 *  - 40 composants maximum par message, 4000 caractères de texte au total.
 */
import {
    ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ContainerBuilder, MediaGalleryBuilder, MessageActionRowComponentBuilder,
    MessageFlags, SectionBuilder, SeparatorBuilder, SeparatorSpacingSize, TextDisplayBuilder,
} from 'discord.js';

export const COLORS = {
    main: 0x5865f2, ok: 0x57f287, warn: 0xfee75c, error: 0xed4245, noel: 0xc0392b, group: 0x3ba7a0, gold: 0xf1c40f, grey: 0x2b2d31,
} as const;

export const hexToInt = (hex: string): number => parseInt(hex.replace('#', ''), 16);

export interface CardField { name: string; value: string }

export interface CardOptions {
    title?: string;
    description?: string;
    color?: number;
    fields?: CardField[];
    footer?: string;
    /** Nom d'une pièce jointe (`profil.png`) à afficher dans le container. */
    image?: string;
    /** Texte alternatif de l'image (accessibilité / lecteurs d'écran). */
    imageAlt?: string;
    /** Lignes « texte + bouton » : le bouton est affiché À CÔTÉ du texte (accessoire de section). */
    sections?: Array<{ text: string; button: ButtonBuilder }>;
    rows?: Array<ActionRowBuilder<MessageActionRowComponentBuilder>>;
}

const MAX_TEXT = 3900;
const clip = (s: string): string => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT - 1)}…` : s);
const text = (content: string): TextDisplayBuilder => new TextDisplayBuilder().setContent(clip(content));
const separator = (large = false): SeparatorBuilder =>
    new SeparatorBuilder().setDivider(true).setSpacing(large ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small);

/** Construit un container : titre, description, champs, image, boutons, pied de page. */
export function card(opts: CardOptions): ContainerBuilder {
    const c = new ContainerBuilder().setAccentColor(opts.color ?? COLORS.main);
    const head = [opts.title ? `## ${opts.title}` : '', opts.description ?? ''].filter(Boolean).join('\n');
    if (head) c.addTextDisplayComponents(text(head));
    if (opts.image) {
        c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems((i) => {
            i.setURL(`attachment://${opts.image}`);
            if (opts.imageAlt) i.setDescription(opts.imageAlt.slice(0, 1000));
            return i;
        }));
    }
    if (opts.sections?.length) {
        c.addSeparatorComponents(separator());
        opts.sections.forEach((sec, idx) => {
            c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(text(sec.text)).setButtonAccessory(sec.button));
            if (idx < opts.sections!.length - 1) c.addSeparatorComponents(separator());
        });
    }
    if (opts.fields?.length) {
        c.addSeparatorComponents(separator());
        opts.fields.forEach((f, idx) => {
            c.addTextDisplayComponents(text(`**${f.name}**\n${f.value}`));
            if (idx < opts.fields!.length - 1) c.addSeparatorComponents(separator());
        });
    }
    if (opts.rows?.length) {
        c.addSeparatorComponents(separator());
        for (const row of opts.rows) c.addActionRowComponents(row);
    }
    if (opts.footer) c.addTextDisplayComponents(text(`-# ${opts.footer}`));
    return c;
}

export interface V2Options {
    ephemeral?: boolean;
    files?: AttachmentBuilder[];
    /** Par défaut aucune mention n'est envoyée (les @ s'affichent mais ne notifient pas). */
    mentions?: string[];
}

export interface V2Payload {
    components: ContainerBuilder[];
    flags: number;
    files?: AttachmentBuilder[];
    /** Présent à l'édition avec nouvelle image : retire les anciennes pièces jointes. */
    attachments?: never[];
    allowedMentions: { users?: string[]; parse?: never[] };
}

/** Enveloppe un ou plusieurs containers en payload valide pour reply / followUp / update / edit / send. */
export function v2(containers: ContainerBuilder | ContainerBuilder[], opts: V2Options = {}): V2Payload {
    const list = Array.isArray(containers) ? containers : [containers];
    return {
        components: list,
        flags: MessageFlags.IsComponentsV2 | (opts.ephemeral ? MessageFlags.Ephemeral : 0),
        ...(opts.files?.length ? { files: opts.files } : {}),
        allowedMentions: opts.mentions?.length ? { users: opts.mentions } : { parse: [] },
    };
}

/** Variante pour `interaction.update()` / `message.edit()` : on ne rejoue pas Ephemeral (déjà porté par le message). */
export function v2Edit(containers: ContainerBuilder | ContainerBuilder[], opts: Omit<V2Options, 'ephemeral'> = {}): V2Payload {
    const payload = v2(containers, { ...opts, ephemeral: false });
    // Nouvelle image à l'édition : on remplace les anciennes pièces jointes (sinon elles s'accumulent).
    return { ...payload, attachments: [] };
}

/** Raccourcis courants. */
export const okCard = (message: string): ContainerBuilder => card({ description: `✅ ${message}`, color: COLORS.ok });
export const errorCard = (message: string): ContainerBuilder => card({ description: `❌ ${message}`, color: COLORS.error });
export const infoCard = (message: string, title?: string): ContainerBuilder => card({ title, description: message, color: COLORS.main });

export const ok = (message: string, o: V2Options = { ephemeral: true }): V2Payload => v2(okCard(message), o);
export const fail = (message: string, o: V2Options = { ephemeral: true }): V2Payload => v2(errorCard(message), o);
export const info = (message: string, o: V2Options = { ephemeral: true }): V2Payload => v2(infoCard(message), o);

export const row = (...buttons: ButtonBuilder[]): ActionRowBuilder<ButtonBuilder> => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);