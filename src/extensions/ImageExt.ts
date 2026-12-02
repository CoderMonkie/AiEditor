import {
    Image
} from '@tiptap/extension-image';
import {NodeViewRendererProps, mergeAttributes} from "@tiptap/core";
import {bindImageResize, refreshImageResizeViews, resize} from "../util/resize";
import {Plugin, PluginKey} from "@tiptap/pm/state";
import {DecorationSet} from "prosemirror-view";
import {TextSelection} from "prosemirror-state";
import {uuid} from "../util/uuid.ts";
import {createMediaDecoration} from "../util/decorations.ts";
import {getUploader} from "../util/getUploader.ts";
import {getWidthUnit} from "../util/getWidthUnit.ts";
import {Uploader, UploaderEvent} from "../core/AiEditor.ts";
// KAM_COLLAB_IMAGE_RESIZE：图片视图的权限刷新与拖动取消复用现有插件生命周期。

declare module '@tiptap/core' {
    interface Commands<ReturnType> {
        Image: {
            uploadImage: (file: File) => ReturnType;
        };
    }
}

export interface ImageOptions {
    inline: boolean,
    allowBase64: boolean,
    defaultSize: number,
    HTMLAttributes: Record<string, any>,
    uploadUrl?: string,
    uploadHeaders?: (() => Record<string, any>) | Record<string, any>,
    uploader?: Uploader,
    uploaderEvent?: UploaderEvent,
    uploadFormName?: string,
    canResize?: () => boolean,
}

export type ImageAction = {
    type: "add" | "remove";
    id: string;
    pos: number;
}

const key = new PluginKey("aie-image-plugin");
const actionKey = "image_action";
export const ImageExt = Image.extend<ImageOptions>({

        name: "image",
        draggable: true,
        selectable: true,

        addOptions() {
            return {
                ...this.parent?.(),
                uploadUrl: "",
                uploadHeaders: {},
                uploader: void 0,
                defaultSize: 350,
            }
        },

        allowGapCursor() {
            return !this.options.inline;
        },

        addAttributes() {
            return {
                src: {
                    default: '',
                    parseHTML: (element) => `${element.getAttribute('src') ?? ''}`,
                },
                alt: {
                    default: '',
                    parseHTML: (element) => `${element.getAttribute('alt') ?? ''}`,
                    renderHTML: ({alt}) => alt ? {alt} : {}
                },
                title: {
                    default: '',
                    parseHTML: (element) => `${element.getAttribute('title') ?? ''}`,
                    renderHTML: ({title}) => title ? {title} : {}
                },
                width: {
                    default: this.options.defaultSize,
                    parseHTML: (element) => `${element.getAttribute('width') ?? ''}`,
                    renderHTML: ({width}) => width ? {width} : {}
                },
                height: {
                    default: 'auto',
                    parseHTML: (element) => `${element.getAttribute('height') ?? ''}`,
                    renderHTML: ({height}) => height ? {height} : {}
                },
                align: {
                    default: 'left',
                    parseHTML: (element) => {
                        return element.getAttribute('data-align') || element.getAttribute('align');
                    },
                    renderHTML: ({align}) => {
                        return align ? {'data-align': align} : {}
                    }
                },
                href: {
                    default: null,
                    parseHTML: (element) => {
                        if (element.parentElement?.tagName === 'A') {
                            return element.parentElement.getAttribute('href');
                        }
                    }
                },
                target: {
                    default: null,
                    parseHTML: (element) => {
                        if (element.parentElement?.tagName === 'A') {
                            return element.parentElement.getAttribute('target');
                        }
                    },
                },
                'data-src': {
                    default: null,
                    parseHTML: (element) => `${element.getAttribute('data-src') ?? ''}`,
                    renderHTML: (attrs) => {
                        if (!attrs['data-src']) {
                            return {}
                        } else {
                            return {'data-src': attrs['data-src']}
                        }
                    }
                },
                loading: {
                    default: null,
                    parseHTML: (element) => `${element.getAttribute('loading') ?? ''}`,
                    renderHTML: ({loading}) => loading ? {loading} : {}
                }
            };
        },

        parseHTML() {
            return [
                {
                    tag: this.options.allowBase64
                        ? 'img[src]'
                        : 'img[src]:not([src^="data:"])',
                },
            ];
        },

        renderHTML({HTMLAttributes}) {
            const attrs = mergeAttributes(this.options.HTMLAttributes!, HTMLAttributes);
            if (attrs.href) {
                return ["div",
                    {style: `text-align:${attrs['data-align'] || 'left'}`},
                    ["a", {href: attrs.href, target: attrs.target},
                        ["img", {...attrs, href: null, target: null},]
                    ]
                ];
            }
            attrs['target'] = null;
            return ["div",
                {style: `text-align:${attrs['data-align'] || 'left'}`},
                ['img', attrs,]
            ];
        },


        addCommands() {
            return {
                ...this.parent?.(),

                uploadImage: (file: File) => () => {
                    const headers = (typeof this.options.uploadHeaders === "object") ? this.options.uploadHeaders :
                        ((typeof this.options.uploadHeaders === "function") ? this.options.uploadHeaders() : {});

                    if (this.options.uploaderEvent && this.options.uploaderEvent.onUploadBefore) {
                        if (this.options.uploaderEvent.onUploadBefore(file, this.options.uploadUrl!, headers) === false) {
                            return false;
                        }
                    }

                    setTimeout(() => {
                        this.editor.commands.deleteSelection();
                    })

                    const id = uuid();
                    const {state: {tr}, view, schema} = this.editor!

                    view.dispatch(tr.setMeta(actionKey, {
                        type: "add",
                        id,
                        pos: tr.selection.from,
                    }));


                    const uploader = this.options.uploader || getUploader(this.options.uploadUrl!);
                    const uploadFormName = this.options.uploadFormName || "image";
                    uploader(file, this.options.uploadUrl!, headers, uploadFormName)
                        .then(json => {
                            //process on success
                            if (this.options.uploaderEvent?.onSuccess) {
                                const result = this.options.uploaderEvent.onSuccess(file, json);
                                if (typeof result === "boolean" && !result) {
                                    return;
                                }
                                if (typeof result === "object") {
                                    json = result;
                                }
                            }

                            if (json.errorCode === 0 && json.data && json.data.src) {
                                const decorations = key.getState(this.editor.state) as DecorationSet;
                                let found = decorations.find(void 0, void 0, spec => spec.id == id)
                                view.dispatch(view.state.tr
                                    .insert(found[0].from - 1, schema.nodes.image.create({
                                        src: json.data.src,
                                        alt: json.data.alt,
                                        align: json.data.align || "left",
                                        width: json.data.width || this.options.defaultSize,
                                        height: json.data.height || "auto",
                                        'data-src': json.data['data-src'],
                                        loading: json.data.loading,
                                        class: json.data.class
                                    }))
                                    .setMeta(actionKey, {type: "remove", id}));
                            } else {
                                view.dispatch(tr.setMeta(actionKey, {type: "remove", id}));
                                if (this.options.uploaderEvent && this.options.uploaderEvent.onFailed) {
                                    this.options.uploaderEvent.onFailed(file, json);
                                }
                            }
                        }).catch((err) => {
                            const {state: {tr}, view} = this.editor!
                            view.dispatch(tr.setMeta(actionKey, {type: "remove", id}));
                            if (this.options.uploaderEvent && this.options.uploaderEvent.onError) {
                                this.options.uploaderEvent.onError(file, err);
                            }
                    })

                    return true;
                }
            }
        },


        addNodeView() {
            return (props: NodeViewRendererProps) => {
                // KAM_COLLAB_IMAGE_RESIZE：原视图共用图片渲染；协作只附加可动态启停的手柄。
                const canResize = this.options.canResize; // 会话缩放许可回调
                const hasHandles = !!canResize || this.editor.isEditable; // 是否预装四角手柄
                const container = document.createElement('div'); // 图片节点容器
                container.innerHTML = `<div class="aie-resize-wrapper">
                    ${hasHandles ? `<div class="aie-resize">
                        <div class="aie-resize-btn-top-left" data-position="left" draggable="${!canResize}"></div>
                        <div class="aie-resize-btn-top-right" data-position="right" draggable="${!canResize}"></div>
                        <div class="aie-resize-btn-bottom-left" data-position="left" draggable="${!canResize}"></div>
                        <div class="aie-resize-btn-bottom-right" data-position="right" draggable="${!canResize}"></div>
                    </div>` : ''}
                    <img class="resize-obj">
                </div>`;
                const wrapper = container.querySelector<HTMLDivElement>('.aie-resize-wrapper')!; // 图片布局外框
                const image = wrapper.querySelector('img')!; // 图片展示元素
                const renderImage = (node: NodeViewRendererProps['node']) => { // 渲染文档中的图片外观
                    const {src, width, height, align, alt} = node.attrs; // 图片地址、宽高、对齐与替代文字
                    const imgWidth = getWidthUnit(width || this.options.defaultSize); // 带单位的图片宽度
                    const percentWidth = imgWidth.indexOf('%') > 0; // 是否按百分比宽度布局
                    const source = node.attrs['data-src'] || src; // 图片实际加载地址
                    container.className = `align-${align}`;
                    image.className = `align-${align} resize-obj`;
                    image.alt = alt || '';
                    if (image.getAttribute('src') !== source) image.setAttribute('src', source);
                    wrapper.style.width = percentWidth ? imgWidth : '';
                    image.style.width = percentWidth ? 'calc(100% - 2px)' : imgWidth;
                    image.style.height = height || 'auto';
                };
                renderImage(props.node);
                if (canResize) {
                    const handles = wrapper.querySelector<HTMLDivElement>('.aie-resize')!; // 四角缩放控制层
                    return {dom: container, ...bindImageResize(props, wrapper, image, handles, renderImage, canResize)};
                }
                if (hasHandles) {
                    resize(container, this.editor.view.dom, (attrs) => this.editor.commands.updateAttributes("image", attrs));
                }
                return {dom: container};
            }
        },


        addProseMirrorPlugins() {
            const editor = this.editor;
            return [
                new Plugin({
                    key: key,
                    view: () => ({ update: () => refreshImageResizeViews(editor) }),
                    state: {
                        init: () => DecorationSet.empty,
                        apply: (tr, set) => {
                            const action = tr.getMeta(actionKey) as ImageAction;
                            if (action) {
                                // update decorations position
                                let removed = false;
                                const newSet = set.map(tr.mapping, tr.doc, {
                                    onRemove: (_) => {
                                        removed = true;
                                    }
                                });

                                if (!removed) {
                                    set = newSet;
                                }

                                // add decoration
                                if (action.type === "add") {
                                    set = set.add(tr.doc, [createMediaDecoration(action)]);
                                }
                                // remove decoration
                                else if (action.type === "remove") {
                                    set = set.remove(set.find(void 0, void 0,
                                        spec => spec.id == action.id));
                                }
                            }
                            return set;
                        }
                    },


                    props: {
                        decorations(state) {
                            return this.getState(state);
                        },

                        handlePaste: (_, event) => {
                            const items = Array.from(event.clipboardData?.items || []);
                            let isImagePasted = false;
                            for (const item of items) {
                                if (item.type.indexOf("image") === 0) {
                                    const file = item.getAsFile();
                                    if (file) {
                                        event.preventDefault();
                                        isImagePasted = true;
                                        this.editor.commands.uploadImage(file);
                                    }
                                }
                            }
                            return isImagePasted;
                        },


                        handleDOMEvents: {
                            drop(view, event) {
                                const hasFiles = event.dataTransfer &&
                                    event.dataTransfer.files &&
                                    event.dataTransfer.files.length

                                if (!hasFiles) return false

                                const images = Array
                                    .from(event.dataTransfer.files)
                                    .filter(file => (/image/i).test(file.type))

                                if (images.length === 0) return false

                                event.preventDefault()

                                const {state: {tr, doc}, dispatch} = view
                                const coordinates = view.posAtCoords({left: event.clientX, top: event.clientY})
                                dispatch(tr.setSelection(TextSelection.create(doc, coordinates!.pos)).scrollIntoView())

                                images.forEach(image => {
                                    editor.commands.uploadImage(image);
                                })

                                return true
                            }
                        },

                        transformPastedHTML(html) {
                            const parser = new DOMParser();
                            const document = parser.parseFromString(html, 'text/html');
                            const body = document.querySelector('body');
                            if (body?.children) {
                                const imgNodes = body.querySelectorAll('p > img');
                                for (const image of imgNodes) {
                                    const imageParent = image.parentNode;
                                    const position = Array.prototype.indexOf.call(body.children, imageParent);
                                    body.insertBefore(image, body.children[position]);
                                }
                                return body.innerHTML;
                            }
                            return html;
                        },
                    }
                }),
            ]
        },

    }
);
