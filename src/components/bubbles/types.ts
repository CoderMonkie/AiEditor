import {AiEditor} from "../../core/AiEditor.ts";
import {Instance} from "tippy.js";
import type {AbstractBubbleMenu} from "../AbstractBubbleMenu.ts";

export type BubbleMenuItem = {
    id: string,
    title?: string,
    icon: string,
    holder?: any,
    isActive?: (editor: AiEditor) => boolean,
    onInit?: (editor: AiEditor, tippyInstance: Instance, parentEle: AbstractBubbleMenu) => any;
    onClick?: (editor: AiEditor, tippyInstance: Instance, parentEle: AbstractBubbleMenu, holder: any) => void;
}

export type AIBubbleMenuItem = {
    prompt: string,
    icon: string,
    title: string,
} | string;

export type TranslateMenuItem = {
    title: string,
    language?: string,
} | string;
