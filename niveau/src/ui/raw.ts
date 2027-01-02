// DESTINATION: niveau/src/ui/raw.ts
/**
 * Composants « Components V2 » récents que discord.js ne gère pas encore (v14.28) :
 *  - Overflow Menu (25) + Menu Action Item (26) : le menu « ⋯ » d'une section ;
 *  - Color Picker (28) dans un modal ;
 *  - Label (18) / File Upload (19) en JSON brut.
 * On les décrit donc en JSON brut (snake_case, tel que l'API Discord l'attend). Les numéros sont écrits en dur
 * exprès : ils ne dépendent ainsi pas de la version de discord-api-types installée.
 * Réf. : https://docs.discord.com/developers/components/reference
 */
import { AttachmentBuilder, MessageFlags } from 'discord.js';

export type Raw = Record<string, unknown>;
export interface RawComponent { toJSON(): Raw }

export const T = {
    ActionRow: 1, Button: 2, TextInput: 4, Section: 9, TextDisplay: 10, MediaGallery: 12, Separator: 14, Container: 17,
    Collapsible: 24,
    Label: 18, FileUpload: 19, OverflowMenu: 25, MenuActionItem: 26, ColorPicker: 28,
} as const;

export const BUTTON = { Primary: 1, Secondary: 2, Success: 3, Danger: 4, Link: 5 } as const;
const MENU_STYLE = { Default: 1, Danger: 2, Link: 3 } as const;

const MAX_TEXT = 3900;
const clip = (s: string, n = MAX_TEXT): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const emojiPayload = (value: string): Raw => {
    const custom = /^<(a?):([A-Za-z0-9_]+):(\d+)>$/.exec(value);
    if (!custom) return { name: value };
    return {
        id: custom[3],
        name: custom[2],
        ...(custom[1] ? { animated: true } : {}),
    };
};

export const textDisplay = (content: string): Raw => ({ type: T.TextDisplay, content: clip(content) });
export const separator = (large = false): Raw => ({ type: T.Separator, divider: true, spacing: large ? 2 : 1 });
export const mediaGallery = (url: string, description?: string): Raw => ({
    type: T.MediaGallery,
    items: [{ media: { url }, ...(description ? { description: clip(description, 1000) } : {}) }],
});
export const section = (texts: string[], accessory: Raw): Raw => ({ type: T.Section, components: texts.map(textDisplay), accessory });
export const actionRow = (...components: Raw[]): Raw => ({ type: T.ActionRow, components });
export const container = (children: Raw[], accentColor?: number): Raw => ({
    type: T.Container, ...(accentColor !== undefined ? { accent_color: accentColor } : {}), components: children,
});
export const collapsible = (items: Array<{ label: string; components: Raw[]; expanded?: boolean }>): Raw => ({
    type: T.Collapsible, items,
});

export interface ButtonOptions { customId?: string; url?: string; label: string; style?: keyof typeof BUTTON; disabled?: boolean; emoji?: string }
export const button = (o: ButtonOptions): Raw => ({
    type: T.Button,
    style: BUTTON[o.style ?? (o.url ? 'Link' : 'Secondary')],
    label: o.label,
    ...(o.url ? { url: o.url } : { custom_id: o.customId }),
    ...(o.disabled ? { disabled: true } : {}),
    ...(o.emoji ? { emoji: emojiPayload(o.emoji) } : {}),
});


export interface MenuItem {
    label: string;
    /** Action : renvoie une interaction avec ce custom_id. */
    customId?: string;
    /** Lien : ouvre l'URL (pas d'interaction). */
    url?: string;
    description?: string;
    emoji?: string;
    /** « Action aux conséquences irréversibles » (affichée en rouge). */
    danger?: boolean;
    disabled?: boolean;
}

export const menuItem = (i: MenuItem): Raw => ({
    type: T.MenuActionItem,
    label: i.label.slice(0, 80),
    style: i.url ? MENU_STYLE.Link : i.danger ? MENU_STYLE.Danger : MENU_STYLE.Default,
    ...(i.url ? { url: i.url } : { custom_id: i.customId }),
    ...(i.description ? { description: i.description.slice(0, 100) } : {}),
    ...(i.emoji ? { emoji: emojiPayload(i.emoji) } : {}),
    ...(i.disabled ? { disabled: true } : {}),
});

/** Menu "⋯". À placer en accessoire d'une Section (ou dans une Action Row). */
export const overflowMenu = (items: MenuItem[], groupLabel?: string): Raw => ({
    type: T.OverflowMenu,
    groups: [{ ...(groupLabel ? { label: groupLabel } : {}), components: items.map(menuItem) }],
});


export interface TextInputOptions { customId: string; label: string; description?: string; value?: string; placeholder?: string; min?: number; max?: number; required?: boolean }
export const labelTextInput = (o: TextInputOptions): Raw => ({
    type: T.Label,
    label: o.label.slice(0, 45),
    ...(o.description ? { description: o.description.slice(0, 100) } : {}),
    component: {
        type: T.TextInput, custom_id: o.customId, style: 1,
        ...(o.min !== undefined ? { min_length: o.min } : {}), ...(o.max !== undefined ? { max_length: o.max } : {}),
        required: o.required ?? true,
        ...(o.value ? { value: o.value } : {}), ...(o.placeholder ? { placeholder: o.placeholder } : {}),
    },
});

/** Sélecteur de couleur (modal uniquement, dans un Label). `defaultColor` : entier RGB 24 bits. */
export const labelColorPicker = (o: { customId: string; label: string; description?: string; required?: boolean; defaultColor?: number | null }): Raw => ({
    type: T.Label,
    label: o.label.slice(0, 45),
    ...(o.description ? { description: o.description.slice(0, 100) } : {}),
    component: {
        type: T.ColorPicker, custom_id: o.customId, required: o.required ?? false,
        ...(typeof o.defaultColor === 'number' ? { default: o.defaultColor } : {}),
    },
});

export const labelFileUpload = (o: { customId: string; label: string; description?: string; required?: boolean }): Raw => ({
    type: T.Label,
    label: o.label.slice(0, 45),
    ...(o.description ? { description: o.description.slice(0, 100) } : {}),
    component: { type: T.FileUpload, custom_id: o.customId, min_values: 1, max_values: 1, required: o.required ?? true },
});

export const modal = (customId: string, title: string, components: Raw[]): Raw => ({ custom_id: customId, title: title.slice(0, 45), components });


export interface RawPayload {
    components: RawComponent[];
    flags: number;
    files?: AttachmentBuilder[];
    attachments?: never[];
    allowedMentions: { parse: never[] };
}

/** Enveloppe de message V2 (JSON brut). `toJSON` permet de passer l'objet tel quel à reply / update / edit. */
export function rawMessage(children: Raw | Raw[], ephemeral = true, files?: AttachmentBuilder[]): RawPayload {
    const list = Array.isArray(children) ? children : [children];
    return {
        components: list.map((c) => ({ toJSON: () => c })),
        flags: MessageFlags.IsComponentsV2 | (ephemeral ? MessageFlags.Ephemeral : 0),
        ...(files?.length ? { files } : {}),
        allowedMentions: { parse: [] },
    };
}

/** Pour `interaction.update()` : le flag Ephemeral est déjà porté par le message. */
export const rawEdit = (children: Raw | Raw[], files?: AttachmentBuilder[]): RawPayload => ({
    ...rawMessage(children, false, files),
    attachments: [],
});

/** Compte récursivement les composants d'un arbre brut (limite Discord : 40 par message). */
export function countComponents(node: Raw | Raw[]): number {
    const walk = (n: Raw): number => {
        let c = 1;
        for (const key of ['components', 'items']) if (Array.isArray(n[key])) for (const child of n[key] as Raw[]) c += walk(child);
        if (n.accessory) c += walk(n.accessory as Raw);
        if (Array.isArray(n.groups)) for (const g of n.groups as Array<{ components: Raw[] }>) for (const it of g.components) c += walk(it);
        if (n.component) c += walk(n.component as Raw);
        return c;
    };
    return (Array.isArray(node) ? node : [node]).reduce((s, n) => s + walk(n), 0);
}